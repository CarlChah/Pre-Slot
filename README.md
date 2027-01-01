# Pre-Slot

[![Tests](https://github.com/CarlChah/Pre-Slot/actions/workflows/test.yml/badge.svg)](https://github.com/CarlChah/Pre-Slot/actions/workflows/test.yml)

Around half of the time spent picking in a warehouse is just walking. A lot of that is because products stay in the same spot while the orders change. Pre-Slot looks at your orders and tells you which products to move, where to put them, and whether the move is even worth the effort.

**[Try it here](https://gehirn.cc/pre-slot)**, there's nothing to install.

![The same warehouse today and with better slots, with pickers working the same orders](docs/screenshot.jpg)

## How it works

1. **Give it your orders.** One export with your pick history is enough to start, or you can use one of the sample companies.
2. **See your floor.** You get a map of where everything sits and how often it gets picked. Ideally your fast movers are close to the door, and you'll see right away if they're not.
3. **Get the list of moves.** It starts with the ones that save the most, and splits them into what your team can get done in a night.
4. **See if it pays off.** The same crew picks the same orders on today's slots and on the new ones, side by side. Then you get the cost, the savings and the payback.

It also helps if the warehouse isn't open yet. It can tell you how big the building should be, which racks to buy and where everything goes.

![What to do, what it costs and when it pays back](docs/decision.jpg)

## What the sample data shows

You don't have to move everything. For the sample online shop, the plan moves less than half of the products that a full ABC re-slot would, and it saves more.

## Good to know

The sample companies are made up, but it's also been tried on real orders. On public data from a UK gift shop and a footwear warehouse, the plan came out at about 2% to 5% less labor than a good ABC plan. Your files stay in your browser.

If you want to go deeper, [the details are here](docs/details.md): what your files need, how the plan gets made, how it was tested, and how the code is set up.
