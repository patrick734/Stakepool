// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {Test} from "forge-std/Test.sol";
import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {StakeFeeVault} from "../src/StakeFeeVault.sol";
import {Stakepool} from "../src/Stakepool.sol";

contract Coin is ERC20 {
    address public creator;

    constructor(address creator_) ERC20("Coin", "COIN") {
        creator = creator_;
    }

    function mint(address to, uint256 amount) external {
        _mint(to, amount);
    }
}

contract TaxCoin is ERC20 {
    constructor() ERC20("Tax", "TAX") {}

    function mint(address to, uint256 amount) external {
        _mint(to, amount);
    }

    function _update(address from, address to, uint256 value) internal override {
        if (from != address(0) && to != address(0)) {
            super._update(from, address(0xdead), value / 100);
            value -= value / 100;
        }
        super._update(from, to, value);
    }
}

contract StakepoolTest is Test {
    StakeFeeVault vault;
    Stakepool pool;
    Coin coin;
    address dev = makeAddr("dev");
    address funder = makeAddr("funder");
    address alice = makeAddr("alice");
    address bob = makeAddr("bob");

    function setUp() public {
        vm.warp(1_800_000_000);
        vault = new StakeFeeVault(address(this), makeAddr("treasury"));
        pool = new Stakepool(address(this), payable(address(vault)), 200, 5000); // 2% fee, half to the creator
        coin = new Coin(dev);
        vm.deal(funder, 1000 ether);
        for (uint256 i; i < 2; i++) {
            address w = i == 0 ? alice : bob;
            coin.mint(w, 1000 ether);
            vm.prank(w);
            coin.approve(address(pool), type(uint256).max);
        }
    }

    function _stake(address w, uint256 a) internal {
        vm.prank(w);
        pool.stake(address(coin), a);
    }

    function _fund(uint256 v, uint256 d) internal {
        vm.prank(funder);
        pool.fund{value: v}(address(coin), d);
    }

    function test_streamsProRata_andFeeSplit() public {
        _stake(alice, 300 ether);
        _stake(bob, 100 ether);
        _fund(10 ether, 10 days); // 9.8 to stakers, 0.1 creator, 0.1 vault
        assertEq(pool.owed(dev), 0.1 ether);
        assertEq(address(vault).balance, 0.1 ether);
        assertEq(pool.getPool(address(coin)).funded, 9.8 ether);
        vm.warp(block.timestamp + 5 days);
        assertApproxEqAbs(pool.pendingOf(address(coin), alice), 3.675 ether, 1e9); // 3/4 of half
        assertApproxEqAbs(pool.pendingOf(address(coin), bob), 1.225 ether, 1e9);
        vm.warp(block.timestamp + 10 days); // past the end
        uint256 before = alice.balance;
        vm.prank(alice);
        pool.claim(address(coin));
        assertApproxEqAbs(alice.balance - before, 7.35 ether, 1e9);
        assertEq(pool.ratePerSecond(address(coin)), 0);
        vm.prank(alice);
        vm.expectRevert(Stakepool.NothingOwed.selector);
        pool.claim(address(coin));
        // The creator's share: anyone can send it, always to the creator.
        vm.prank(bob);
        pool.claimCreator(dev);
        assertEq(dev.balance, 0.1 ether);
    }

    function test_lateStakerOnlyEarnsFromWhenTheyStake() public {
        _stake(alice, 100 ether);
        _fund(10 ether, 10 days);
        vm.warp(block.timestamp + 5 days);
        _stake(bob, 100 ether);
        vm.warp(block.timestamp + 5 days);
        // Alice: all of days 0-5 and half of 5-10. Bob: half of 5-10.
        assertApproxEqAbs(pool.pendingOf(address(coin), alice), 7.35 ether, 1e9);
        assertApproxEqAbs(pool.pendingOf(address(coin), bob), 2.45 ether, 1e9);
    }

    function test_streamPausesWithNobodyStaked_evenPastItsEnd() public {
        _fund(10 ether, 10 days); // nobody staked yet
        vm.warp(block.timestamp + 30 days); // idle for longer than the whole stream
        _stake(alice, 1 ether);
        vm.warp(block.timestamp + 10 days);
        // Alice gets all of it: nothing was lost while the pool was empty.
        assertApproxEqAbs(pool.pendingOf(address(coin), alice), 9.8 ether, 1e9);
        // Empty again mid-stream: the rest waits for the next staker.
        vm.prank(alice);
        pool.exit(address(coin));
        _fund(1 ether, 1 days);
        vm.warp(block.timestamp + 3 days);
        _stake(bob, 1 ether);
        vm.warp(block.timestamp + 1 days);
        assertApproxEqAbs(pool.pendingOf(address(coin), bob), 0.98 ether, 1e9);
    }

    function test_fundingNeverShortensTheStream() public {
        _stake(alice, 1 ether);
        _fund(30 ether, 30 days);
        uint64 end = pool.getPool(address(coin)).periodFinish;
        vm.warp(block.timestamp + 1 days);
        _fund(0.1 ether, 1 days); // a tiny 1-day funding can't squeeze the 30-day stream
        assertEq(pool.getPool(address(coin)).periodFinish, end);
        _fund(1 ether, 60 days); // a longer one extends it
        assertEq(pool.getPool(address(coin)).periodFinish, block.timestamp + 60 days);
        vm.warp(block.timestamp + 61 days);
        // Everything funded (after fees) reaches the only staker.
        assertApproxEqAbs(pool.pendingOf(address(coin), alice), (31.1 ether * 98) / 100, 1e10);
    }

    function test_unstakeExit_andListing() public {
        _stake(alice, 500 ether);
        _fund(1 ether, 1 days);
        vm.warp(block.timestamp + 1 days);
        vm.prank(alice);
        pool.unstake(address(coin), 200 ether);
        assertEq(coin.balanceOf(alice), 700 ether);
        Stakepool.Pool memory p = pool.getPool(address(coin));
        assertEq(p.totalStaked, 300 ether);
        assertEq(p.stakers, 1);
        uint256 before = alice.balance;
        vm.prank(alice);
        pool.exit(address(coin));
        assertEq(coin.balanceOf(alice), 1000 ether);
        assertApproxEqAbs(alice.balance - before, 0.98 ether, 1e9);
        assertEq(pool.getPool(address(coin)).stakers, 0);
        assertEq(pool.getPool(address(coin)).paid, alice.balance - before);
        assertEq(pool.coinsCount(), 1);
        assertEq(pool.coinsPage(0, 5)[0], address(coin));
        assertEq(pool.stakedCoinsOf(alice).length, 1);
    }

    function test_validation() public {
        vm.prank(alice);
        vm.expectRevert(Stakepool.BadAmount.selector);
        pool.stake(address(coin), 0);
        vm.prank(alice);
        vm.expectRevert(Stakepool.BadAmount.selector);
        pool.unstake(address(coin), 1);
        vm.prank(funder);
        vm.expectRevert(Stakepool.BadDuration.selector);
        pool.fund{value: 1 ether}(address(coin), 1 hours);
        vm.prank(funder);
        vm.expectRevert(Stakepool.BadDuration.selector);
        pool.fund{value: 1 ether}(address(coin), 366 days);
        vm.prank(funder);
        vm.expectRevert(Stakepool.NotACoin.selector);
        pool.fund{value: 1 ether}(makeAddr("eoa"), 1 days);
        vm.prank(funder);
        vm.expectRevert(Stakepool.BadAmount.selector);
        pool.fund(address(coin), 1 days);
        TaxCoin tax = new TaxCoin();
        tax.mint(alice, 10 ether);
        vm.startPrank(alice);
        tax.approve(address(pool), type(uint256).max);
        vm.expectRevert(Stakepool.BadAmount.selector);
        pool.stake(address(tax), 10 ether);
        vm.stopPrank();
        vm.expectRevert(Stakepool.InvalidConfig.selector);
        pool.setSettings(501, 5000);
        vm.prank(alice);
        vm.expectRevert();
        pool.setSettings(0, 0);
        // Stray HYPE is refused (there's no receive function).
        (bool ok,) = payable(address(pool)).call{value: 1}("");
        assertFalse(ok);
    }

    /// Whatever happens, the contract always holds enough HYPE for every staker's pending rewards and the creators.
    function testFuzz_solvent(uint256 seed) public {
        address[3] memory who = [alice, bob, makeAddr("carol")];
        coin.mint(who[2], 1000 ether);
        vm.prank(who[2]);
        coin.approve(address(pool), type(uint256).max);
        uint256 r = seed;
        for (uint256 step; step < 30; step++) {
            r = uint256(keccak256(abi.encode(r, step)));
            address w = who[r % 3];
            vm.warp(block.timestamp + (r % 3 days));
            uint256 s = pool.stakeOf(address(coin), w);
            if (r % 4 == 0) {
                _fund((r % 5 ether) + 1, 1 days + (r % 40 days));
            } else if (r % 4 == 1 && s > 0) {
                vm.prank(w);
                pool.unstake(address(coin), (s / 2) + 1);
            } else if (r % 4 == 2 && pool.pendingOf(address(coin), w) > 0) {
                vm.prank(w);
                pool.claim(address(coin));
            } else if (coin.balanceOf(w) > 0) {
                _stake(w, (r % coin.balanceOf(w)) + 1);
            }
        }
        uint256 owedAll = pool.owed(dev);
        for (uint256 i; i < 3; i++) owedAll += pool.pendingOf(address(coin), who[i]);
        assertGe(address(pool).balance, owedAll);
        // Every staker can leave with their tokens.
        for (uint256 i; i < 3; i++) {
            vm.prank(who[i]);
            pool.exit(address(coin));
        }
        assertEq(coin.balanceOf(address(pool)), 0);
    }

    receive() external payable {}
}
