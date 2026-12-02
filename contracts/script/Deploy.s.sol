// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {Script, console2} from "forge-std/Script.sol";
import {StakeFeeVault} from "../src/StakeFeeVault.sol";
import {Stakepool} from "../src/Stakepool.sol";

/**
 * Deploys Stakepool on Elysium mainnet: the fee vault and the pools. Funding pays FEE_BPS (2% by default), and
 * CREATOR_SHARE_BPS (50%) of that goes to the coin's creator.
 *
 *   forge script script/Deploy.s.sol --rpc-url <elysium rpc> --broadcast --account <keystore>
 */
contract Deploy is Script {
    function run() external returns (StakeFeeVault vault, Stakepool pool) {
        if (block.chainid != 99901 && !vm.envOr("ALLOW_OTHER_CHAIN", false)) {
            revert("Not Elysium mainnet (chain 99901)");
        }
        vm.startBroadcast();
        address owner = vm.envOr("OWNER", msg.sender);
        address treasury = vm.envOr("TREASURY", owner);
        vault = new StakeFeeVault(owner, treasury);
        pool = new Stakepool(owner, payable(address(vault)), uint16(vm.envOr("FEE_BPS", uint256(200))), uint16(vm.envOr("CREATOR_SHARE_BPS", uint256(5000))));
        vm.stopBroadcast();
        console2.log("StakeFeeVault:", address(vault));
        console2.log("Stakepool:    ", address(pool));
        console2.log("Owner:", owner, "Treasury:", treasury);
        console2.log("Deployed at block (approx):", block.number);
    }
}
