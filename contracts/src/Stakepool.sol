// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {Ownable, Ownable2Step} from "@openzeppelin/contracts/access/Ownable2Step.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

/// @notice Montra coins expose the wallet that launched them.
interface ICreatorToken {
    function creator() external view returns (address);
}

/**
 * @title Stakepool
 * @notice A staking pool for every coin launched on Montra. Anyone funds a pool with HYPE; holders stake the coin and
 *         earn that HYPE, streamed every second, in proportion to their stake.
 *
 *          - `fund(coin, duration)`: the HYPE sent (minus a small fee) is added to the pool's stream. Together with
 *            whatever hasn't streamed yet, it is spread evenly until the later of the current end and now + duration,
 *            so funding can lengthen a stream but never cut one short.
 *          - While nobody is staking, the stream pauses (its end moves out by the idle time), so no HYPE is lost.
 *          - `stake`, `unstake`, `claim` and `exit` work any time; there is no lock and no penalty.
 *
 *         A fee (`feeBps`, at most `MAX_FEE_BPS`) is taken from each funding; `creatorShareBps` of it is credited to the
 *         coin's creator (claimable by anyone on their behalf), the rest goes to the fee vault. Stakes and rewards are
 *         never touched by the owner, who can change only the fee and that split.
 */
contract Stakepool is Ownable2Step, ReentrancyGuard {
    using SafeERC20 for IERC20;

    uint256 public constant BPS = 10_000;
    uint16 public constant MAX_FEE_BPS = 500;
    uint256 public constant MIN_DURATION = 1 days;
    uint256 public constant MAX_DURATION = 365 days;
    uint256 private constant ACC = 1e18;

    struct Pool {
        uint256 totalStaked;
        uint32 stakers;
        uint64 periodFinish;
        uint64 lastUpdate;
        uint256 rewardRate; // HYPE wei per second, scaled by 1e18
        uint256 rewardPerToken; // accumulated, scaled by 1e18
        uint256 funded; // HYPE added to the stream in all (after fees)
        uint256 paid; // HYPE claimed by stakers in all
    }

    address payable public immutable feeVault;
    uint16 public feeBps;
    uint16 public creatorShareBps;

    mapping(address coin => Pool) private _pools;
    mapping(address coin => mapping(address wallet => uint256)) public stakeOf;
    mapping(address coin => mapping(address wallet => uint256)) private _paidPerToken;
    mapping(address coin => mapping(address wallet => uint256)) private _accrued;
    mapping(address wallet => address[]) private _stakedCoins;
    mapping(address coin => mapping(address wallet => bool)) private _everStaked;
    address[] public coins;
    mapping(address coin => bool) public listed;
    /// @notice Creators' share of funding fees, waiting to be claimed.
    mapping(address wallet => uint256) public owed;
    mapping(address wallet => uint256) public earned;

    event Funded(address indexed coin, address indexed funder, uint256 amount, uint256 fee, uint256 creatorCut, uint64 periodFinish);
    event Staked(address indexed coin, address indexed wallet, uint256 amount, uint256 total);
    event Unstaked(address indexed coin, address indexed wallet, uint256 amount, uint256 total);
    event RewardPaid(address indexed coin, address indexed wallet, uint256 amount);
    event CreatorClaimed(address indexed wallet, uint256 amount);
    event SettingsSet(uint16 feeBps, uint16 creatorShareBps);

    error InvalidConfig();
    error BadAmount();
    error BadDuration();
    error NotACoin();
    error NothingOwed();
    error TransferFailed();

    constructor(address owner_, address payable feeVault_, uint16 feeBps_, uint16 creatorShareBps_) Ownable(owner_) {
        if (feeVault_ == address(0)) revert InvalidConfig();
        feeVault = feeVault_;
        _set(feeBps_, creatorShareBps_);
    }

    // ------------------------------------------------------------------ funding

    /// @notice Adds the HYPE sent to `coin`'s rewards, streamed until at least now + `duration` seconds.
    function fund(address coin, uint256 duration) external payable nonReentrant {
        if (coin.code.length == 0) revert NotACoin();
        if (msg.value == 0) revert BadAmount();
        if (duration < MIN_DURATION || duration > MAX_DURATION) revert BadDuration();
        _list(coin);
        _update(coin, address(0));
        Pool storage p = _pools[coin];

        uint256 fee = (msg.value * feeBps) / BPS;
        uint256 amount = msg.value - fee;
        uint256 left = block.timestamp < p.periodFinish ? (p.periodFinish - block.timestamp) * p.rewardRate : 0;
        uint256 finish = block.timestamp + duration;
        if (finish < p.periodFinish) finish = p.periodFinish;
        p.rewardRate = (left + amount * ACC) / (finish - block.timestamp);
        p.periodFinish = uint64(finish);
        p.lastUpdate = uint64(block.timestamp);
        p.funded += amount;

        uint256 cut;
        if (fee != 0) {
            address creator = _creatorOf(coin);
            if (creator != address(0)) {
                cut = (fee * creatorShareBps) / BPS;
                owed[creator] += cut;
                earned[creator] += cut;
            }
            if (fee - cut != 0) _send(feeVault, fee - cut);
        }
        emit Funded(coin, msg.sender, amount, fee, cut, p.periodFinish);
    }

    // ------------------------------------------------------------------ staking

    /// @notice Stakes `amount` of `coin` (approve first). Coins that take a fee on transfer are refused.
    function stake(address coin, uint256 amount) external nonReentrant {
        if (amount == 0) revert BadAmount();
        _list(coin);
        _update(coin, msg.sender);
        uint256 before = IERC20(coin).balanceOf(address(this));
        IERC20(coin).safeTransferFrom(msg.sender, address(this), amount);
        if (IERC20(coin).balanceOf(address(this)) - before != amount) revert BadAmount();
        Pool storage p = _pools[coin];
        if (stakeOf[coin][msg.sender] == 0) p.stakers += 1;
        stakeOf[coin][msg.sender] += amount;
        p.totalStaked += amount;
        if (!_everStaked[coin][msg.sender]) {
            _everStaked[coin][msg.sender] = true;
            _stakedCoins[msg.sender].push(coin);
        }
        emit Staked(coin, msg.sender, amount, stakeOf[coin][msg.sender]);
    }

    /// @notice Takes `amount` of your stake back. Rewards earned so far stay claimable.
    function unstake(address coin, uint256 amount) public nonReentrant {
        _unstake(coin, amount);
    }

    /// @notice Sends you the HYPE your stake in `coin` has earned.
    function claim(address coin) public nonReentrant returns (uint256 amount) {
        amount = _claim(coin);
        if (amount == 0) revert NothingOwed();
    }

    /// @notice Unstakes everything and claims your rewards in one go.
    function exit(address coin) external nonReentrant {
        uint256 s = stakeOf[coin][msg.sender];
        if (s != 0) _unstake(coin, s);
        _claim(coin);
    }

    /// @notice Sends a creator their share of funding fees. Anyone may call it; it always pays that wallet.
    function claimCreator(address wallet) external nonReentrant returns (uint256 amount) {
        amount = owed[wallet];
        if (amount == 0) revert NothingOwed();
        owed[wallet] = 0;
        _send(wallet, amount);
        emit CreatorClaimed(wallet, amount);
    }

    // ------------------------------------------------------------------ views

    function getPool(address coin) external view returns (Pool memory p) {
        p = _pools[coin];
        p.rewardPerToken = _rewardPerTokenNow(p);
    }

    function getPools(address[] calldata list) external view returns (Pool[] memory out) {
        out = new Pool[](list.length);
        for (uint256 i; i < list.length; ++i) {
            out[i] = _pools[list[i]];
        }
    }

    /// @notice HYPE `wallet` can claim from `coin`'s pool right now.
    function pendingOf(address coin, address wallet) public view returns (uint256) {
        Pool memory p = _pools[coin];
        return _accrued[coin][wallet] + (stakeOf[coin][wallet] * (_rewardPerTokenNow(p) - _paidPerToken[coin][wallet])) / ACC;
    }

    /// @notice HYPE per second streaming to `coin`'s stakers right now (0 if the stream has ended or is paused).
    function ratePerSecond(address coin) external view returns (uint256) {
        Pool storage p = _pools[coin];
        return block.timestamp < p.periodFinish && p.totalStaked > 0 ? p.rewardRate / ACC : 0;
    }

    function coinsCount() external view returns (uint256) {
        return coins.length;
    }

    function coinsPage(uint256 start, uint256 limit) external view returns (address[] memory out) {
        uint256 n = coins.length;
        if (start >= n) return new address[](0);
        uint256 end = start + limit > n ? n : start + limit;
        out = new address[](end - start);
        for (uint256 i = start; i < end; ++i) {
            out[i - start] = coins[i];
        }
    }

    /// @notice Every coin `wallet` has ever staked (it may have 0 staked now).
    function stakedCoinsOf(address wallet) external view returns (address[] memory) {
        return _stakedCoins[wallet];
    }

    function setSettings(uint16 feeBps_, uint16 creatorShareBps_) external onlyOwner {
        _set(feeBps_, creatorShareBps_);
    }

    // --------------------------------------------------------------- internal

    function _unstake(address coin, uint256 amount) private {
        uint256 s = stakeOf[coin][msg.sender];
        if (amount == 0 || amount > s) revert BadAmount();
        _update(coin, msg.sender);
        Pool storage p = _pools[coin];
        stakeOf[coin][msg.sender] = s - amount;
        p.totalStaked -= amount;
        if (s == amount) p.stakers -= 1;
        IERC20(coin).safeTransfer(msg.sender, amount);
        emit Unstaked(coin, msg.sender, amount, s - amount);
    }

    function _claim(address coin) private returns (uint256 amount) {
        _update(coin, msg.sender);
        amount = _accrued[coin][msg.sender];
        if (amount == 0) return 0;
        _accrued[coin][msg.sender] = 0;
        _pools[coin].paid += amount;
        _send(msg.sender, amount);
        emit RewardPaid(coin, msg.sender, amount);
    }

    /// @dev Brings the pool's accumulator up to now (pausing the stream for any time nobody was staked), then
    ///      settles `wallet`'s earnings (skip with address(0)).
    function _update(address coin, address wallet) private {
        Pool storage p = _pools[coin];
        if (p.totalStaked == 0) {
            // Nobody has been staked since lastUpdate: the unstreamed part waits, so shift the end out by the idle time.
            if (p.lastUpdate < p.periodFinish && block.timestamp > p.lastUpdate) p.periodFinish += uint64(block.timestamp - p.lastUpdate);
        } else {
            uint256 until = block.timestamp < p.periodFinish ? block.timestamp : p.periodFinish;
            if (until > p.lastUpdate) p.rewardPerToken += ((until - p.lastUpdate) * p.rewardRate) / p.totalStaked;
        }
        if (block.timestamp > p.lastUpdate) p.lastUpdate = uint64(block.timestamp);
        if (wallet != address(0)) {
            _accrued[coin][wallet] += (stakeOf[coin][wallet] * (p.rewardPerToken - _paidPerToken[coin][wallet])) / ACC;
            _paidPerToken[coin][wallet] = p.rewardPerToken;
        }
    }

    function _rewardPerTokenNow(Pool memory p) private view returns (uint256) {
        uint256 until = block.timestamp < p.periodFinish ? block.timestamp : p.periodFinish;
        if (until <= p.lastUpdate || p.totalStaked == 0) return p.rewardPerToken;
        return p.rewardPerToken + ((until - p.lastUpdate) * p.rewardRate) / p.totalStaked;
    }

    function _list(address coin) private {
        if (!listed[coin]) {
            listed[coin] = true;
            coins.push(coin);
            _pools[coin].lastUpdate = uint64(block.timestamp);
        }
    }

    function _set(uint16 feeBps_, uint16 creatorShareBps_) private {
        if (feeBps_ > MAX_FEE_BPS || creatorShareBps_ > BPS) revert InvalidConfig();
        feeBps = feeBps_;
        creatorShareBps = creatorShareBps_;
        emit SettingsSet(feeBps_, creatorShareBps_);
    }

    function _creatorOf(address coin) private view returns (address) {
        try ICreatorToken(coin).creator() returns (address c) {
            return c;
        } catch {
            return address(0);
        }
    }

    function _send(address to, uint256 amount) private {
        (bool ok,) = to.call{value: amount}("");
        if (!ok) revert TransferFailed();
    }
}
