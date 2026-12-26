# Set up Premium

Premium says "not on sale yet" until these steps are done. **No price has been chosen. That is your decision.**

1. Sign the paid apps agreements and add bank and tax details in App Store Connect and Play Console.
2. In **both** stores create a one-time product (Apple: non-consumable) with the id `premium_lifetime`, and set your price.
3. Create a [RevenueCat](https://www.revenuecat.com) project with an iOS app and an Android app. Follow its steps to connect the store keys. Those keys go into RevenueCat only, never into this repository.
4. Add an entitlement called `premium`, and attach both products. An offering is not needed.
5. Copy the two **public** SDK keys (they start with `appl_` and `goog_`) to EAS as `EXPO_PUBLIC_REVENUECAT_IOS_KEY` and `EXPO_PUBLIC_REVENUECAT_ANDROID_KEY`.
6. Test with an Apple sandbox account and a Play license tester. No real money is charged.

Test each of these on a real phone before release: buy, cancel, restore on a second phone, open in airplane mode after buying, refund, and Ask to Buy.

Currently in Premium: no ads, every card color, detailed stats, unlimited saved rule presets, and changing a whole deck at once. Any of these can be made free in the dashboard. Rooms, categories, custom decks, difficulty and rules are free and are not behind a switch.
