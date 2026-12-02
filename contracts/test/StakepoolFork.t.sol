// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {Test} from "forge-std/Test.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {StakeFeeVault} from "../src/StakeFeeVault.sol";
import {Stakepool} from "../src/Stakepool.sol";

/// A pool for a live Montra coin on a fork of Elysium. Skipped unless ELYSIUM_RPC_URL is set.
///   ELYSIUM_RPC_URL=https://rpc.elysium.kinetiq.xyz forge test --match-contract StakepoolFork -vv
contract StakepoolForkTest is Test {
    address constant ROOM = 0x431387f7f22370553B15cC561cD325CFd0b70ac1;
    address constant ROOM_CREATOR = 0xB08Abe37b9Dd68cc6916061f05b8e75C4c5B5f31;

    function setUp() public {
        string memory url = vm.envOr("ELYSIUM_RPC_URL", string(""));
        if (bytes(url).length == 0) vm.skip(true);
        vm.createSelectFork(url);
    }

    function test_roomPool() public {
        StakeFeeVault vault = new StakeFeeVault(address(this), address(this));
        Stakepool pool = new Stakepool(address(this), payable(address(vault)), 200, 5000);
        address a = makeAddr("a");
        address b = makeAddr("b");
        deal(ROOM, a, 3_000_000 ether);
        deal(ROOM, b, 1_000_000 ether);
        vm.prank(a);
        IERC20(ROOM).approve(address(pool), type(uint256).max);
        vm.prank(b);
        IERC20(ROOM).approve(address(pool), type(uint256).max);
        vm.prank(a);
        pool.stake(ROOM, 3_000_000 ether);
        vm.prank(b);
        pool.stake(ROOM, 1_000_000 ether);
        vm.deal(ROOM_CREATOR, 5 ether);
        vm.prank(ROOM_CREATOR); // the team funds its own pool
        pool.fund{value: 1 ether}(ROOM, 7 days);
        vm.warp(block.timestamp + 7 days);
        emit log_named_decimal_uint("a earned (75% of the stake)", pool.pendingOf(ROOM, a), 18);
        emit log_named_decimal_uint("b earned (25%)", pool.pendingOf(ROOM, b), 18);
        assertApproxEqAbs(pool.pendingOf(ROOM, a), 0.735 ether, 1e9);
        assertApproxEqAbs(pool.pendingOf(ROOM, b), 0.245 ether, 1e9);
        assertEq(pool.owed(ROOM_CREATOR), 0.01 ether);
        vm.prank(b);
        pool.exit(ROOM);
        assertEq(IERC20(ROOM).balanceOf(b), 1_000_000 ether);
        assertApproxEqAbs(b.balance, 0.245 ether, 1e9);
    }
}
