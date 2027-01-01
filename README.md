# Pre-Slot

[![Tests](https://github.com/CarlChah/Pre-Slot/actions/workflows/test.yml/badge.svg)](https://github.com/CarlChah/Pre-Slot/actions/workflows/test.yml)

**[Open the live tool](https://gehirn.cc/pre-slot)**, or save [the page](https://github.com/CarlChah/Pre-Slot/raw/main/index.html) and open it in your browser. It is one file and works without a connection.

**Built for a warehouse whose pickers spend their shift walking, because the products no longer sit where today's orders need them.** Pre-Slot shows the manager which products to move first, tonight, what every move is worth, and when the work has paid for itself. For a building that has not opened yet, it says which size and which racks cost least, and where everything goes.

It works from real orders, runs the day on today's slots and on better ones, side by side, and ends in a one-page brief. One export is enough to start: a pick history with the date, order, item, quantity and slot of every line. Everything runs in the browser. It also comes with [the real orders of a UK gift shop](#is-it-realistic) to try it on.

Why it pays: picking is often put at [55% of what a warehouse costs to run](https://pure.eur.nl/ws/portalfiles/portal/46713708/DesignandControl_2007.pdf), and walking at [55% of the picking](https://www2.isye.gatech.edu/~spyros/courses/IE6202/Fall-2002/Bartholdi-Hackman.pdf). A slotting system is usually a project of its own: the consultancy MWPVL put a typical one at [$75,000 to $100,000 and four to six months to start](https://mwpvl.com/MWPVL_International_-_Options_to_Improve_Productivity_at_Your_Piece_Pick_Distribution_Center.pdf) in 2016. This page gives a first answer from an order export the same day.

![The story the page plays: what today's floor loses every working day, how far one picker walks in a few minutes, tonight's moves and the nights after while the savings count up, both plans racing through the same day, and the result](docs/preview.webp)

![Two floor plans of the same warehouse with pickers working the same orders, and the savings below](docs/screenshot.jpg)

![The list of where to store every item, with the rack, aisle, bay and level of one item, the reasons, and the cost of the next best slots](docs/store.jpg)

## First the setup, then the answer

Nothing is worked out until the setup is done, because a plan for the wrong kind of warehouse would mislead. The page goes through it step by step: industry, data, building, racks, strategy and people. The same choices stay at the top afterwards.

![The strategy step: what counts as fast is chosen on the left, and today's floor on the right shows the fast movers darker](docs/setup.jpg)

**What counts as a fast mover depends on the industry**, so that comes first. It is a suggestion you can change under Strategy.

| Industry | Fast means | Why |
|---|---|---|
| E-commerce | Times picked | Every order line is a walk, whatever its size |
| Consumer goods | Units | A few products ship many units at a time |
| Grocery retail | Pallets | Volume fills the trucks, so bulky sellers sit by the doors |

Counting units or pallets pulls the products that carry the volume closer to the doors, even where a few seconds of picking would say otherwise. For the made-up grocer that costs about 7% of the saving that counting picks would bring. For the distributor it saves more.

**The floor is a heatmap: the darker a slot, the faster its product moves.** Dark squares belong by the doors, and a line above the floor says how much of the volume is handled there, today and in the new plan. Color by also shows the kinds of rack, what moves, reach, refills, one category, or where people walk.

## What the orders say

The Data analytics page reads the same orders for the industry you chose. An online shop sees first how many orders are a single line and what is bought together. A grocer sees which products fill a pallet a day and what has to be stacked at the bottom.

![Data analytics: what stands out and what to do about it, the ABC segments, and how steady each segment sells](docs/analytics.jpg)

- **ABC segments** by picks, units or pallets: A is the first 80%, B the next 15%, C the rest, with how many of each sit by the doors today and in the new plan.
- **How steady they sell.** X varies by up to half of its average from day to day, Y by up to all of it, Z by more.
- **Categories and how they move**, the lines in an order, the days of the week, pairs that share an order more often than chance, and products that rise or fall.
- Every product with its segment, to search or to download in Excel.

## From problem to decision

| The question | What the page answers |
|---|---|
| What does it cost to do nothing? | Dollars lost every working day and every year at today's slots, and why: how many of the slots nearest packing hold items that hardly sell |
| What could we do? | Tonight's moves only, the best quarter, every move that pays back, or new racks as well, next to each other |
| Why not just sort by sales? | What a plain ABC re-slot of the whole building would cost and save, in the same table. For the made-up online shop it moves 2,995 items to save $68,600 a year. The plan moves 1,314 and saves $77,100, and its first night alone pays for itself in 6 working days |
| What does it take, and when is it paid back? | Hours of work and money, once. A line shows how far ahead or behind you are on every working day of the first year |
| What could go wrong? | What is left of the savings if sales change or our times are off, and what to do about it |
| What happens next? | The steps, from the first night to the next season |
| Did it work? | The orders since, on the old slots and on the new ones: what the moves really saved, next to what was promised |
| Not open yet: what should we build? | Racks, rent and labor of each building over five years, and the one that costs least with room for new items |

![The decision tab: the ways forward with cost, savings and payback, the first year day by day, the risks and the next steps](docs/decision.jpg)

One button turns this into a [one-page PDF brief](docs/sample-brief.pdf) for the person who signs off, another into a [business case in Excel](docs/sample-business-case.xlsx) for the person who checks the numbers. Every result in it is a formula, so finance can put in its own labor cost, working days, discount rate or the share of saved hours that really turns into money, and see the payback move. If new racks do not pay for themselves, the page says so and recommends the moves alone.

Three made-up companies are built in, so you can show the one closest to yours. Each comes with its industry. No file at hand? Give your items, orders, lines and pickers there, and the page makes up a company of your size for a rough first answer.

| Made-up company | Doing nothing costs | Tonight's moves | Every move that pays back |
|---|---|---|---|
| Household goods distributor, 7 pickers, 1,200 items | $79 a working day | 26 moves win back 24% | $2,900 once, saves $20,000 a year |
| Online shop, 14 pickers, 4,000 orders a day | $302 a working day | 66 moves win back 24% | $7,700 once, saves $77,000 a year. The day's last order is picked 49 minutes earlier. When it gets twice as busy, 8 temps are enough instead of 11 |
| Grocer that delivers to corner stores, 22 pickers | $237 a working day | 93 moves win back 53% | $5,600 once, saves $60,500 a year |

![Did it work: the hours the moves saved on each of the five days since, against what was promised](docs/proof.jpg)

If the distributor were moving into a new building, the page would find one of 24,800 square feet instead of 32,200 that costs about $660,000 less over five years, most of it rent. It holds more reserve pallets than the first one and still leaves 5% of its slots empty for new items.

![Which building costs least: racks, rent and labor of three buildings over five years](docs/building.jpg)

## What you can do

**Decide**

- **Re-slot a running warehouse.** A ranked move list, cut into nights for the people and hours you have. A slider shows what the first 10, 50 or 300 moves would save, cost and pay back.
- **Plan an empty building.** Every item gets a place, compared with a careful ABC plan and with shelves in the order of the item numbers. If the plan and ABC come out less than 1% apart, the page says that either will do. One button looks at several hundred buildings and plans the best few to find the one that costs least over five years: aisles, bays, levels, slots on a level, and a cross-aisle in the middle or not.
- **Change the racks.** Pallet rack, double-deep, pallet flow, case rack, carton flow, shelving or bins, aisle by aisle. What new racks add is shown apart from the moves, because good moves alone can make any rack look worth its money.
- **Plan for the peak.** How many orders the crew can finish in a shift, how many pickers a busier day needs, and what the temps cost with and without the moves.
- **Ask how sure it is.** The hours saved on every single day, and what is left if sales change or the times are off. Put in the lines an hour your crew really picks, and the model matches it.

**Do**

- **Take tonight's moves to the floor.** A printed [move sheet](docs/sample-move-sheet.pdf) for each person, shared out so that nobody waits long for a slot somebody else has to clear, and a list for your warehouse system. Mark the night as done, and the plan carries on from there.
- **Look up where to store every item.** Rack, aisle, bay, level and slot of each SKU, with the reasons from your orders and what the next best slot would cost. New products get a slot before they sell.
- **Check that it worked, and stay slotted.** Drop in the orders since. The page runs them on the old slots and the new ones, and says whether the moves saved what they promised. The next moves then follow what sells now.

**Show**

- **Watch it work.** The same crew picks the same orders on both plans. Pickers queue when two need one bay, slots run empty, trucks refill them, and the page opens on the floor plan. 3D is one click away, to see the racks you chose or to ride along behind a picker.
- **Play the story.** One button turns the plan on the page, also one from your own data, into a one-minute film for a meeting.
- **Show me around.** A walk through the page in twelve stops, trying each control yourself.
- **Use your own money and units.** Dollars, pounds, euros and 13 other currencies, feet and pounds or meters and kilograms: on the page, in the brief and in the Excel file. A file in centimeters switches by itself.
- **Compare and keep.** Put plans side by side, let the page try all five goals, and save everything in one file.

The crew, routing, carts or zones, orders picked together, weight and hazmat rules, look-alikes, product families, time standards and wages can all be set. Nothing leaves your browser.

### What your files can look like

| File | Must have | Better with |
|---|---|---|
| Orders | Order ID, Item ID | Date, Quantity. Two weeks or more |
| Items | Item ID | Length, Width, Height, Weight, and Current slot to compare with today |
| Slots | Slot ID | Type, Aisle, Bay, Level, or IDs that say where they are, like `04-12-B2` or `A010203` |

Excel or text, one file or several, for example one order file a week. The page finds the title row, matches the columns by their usual names (in English, French, German and Spanish, and the field names of SAP and other systems), and works out inches or centimeters, pounds or kilograms, and whether 03/04 is March or April. It reads aisle, bay, level and position from location codes, also with the site in front. Items that share a slot each get their part of it. If two columns could be the item or the slot, it takes the one that tells items apart. Returns, postage and other fees on the orders are left out. A pick history that names the slot of every line is enough to see what to move first. Order dates, item sizes and current slots can also come in files of their own, as SAP keeps them. Where an item has a row for the each, the case and the pallet, the one its orders are written in is used. If someone else has to do the export, the page has a request you can copy and send. Where one code stands for all sizes or colors of a product, each of them becomes an item. Without any sizes it asks what you mostly pick, and without dates how many days the orders cover. Everything it understood is shown, columns it did not use are named, and you can correct it before the data is used. Missing sizes and weights are estimated from similar items, reserve locations are left out, so are levels and aisles where nobody picks unless you say they are free, and every repair is listed with its rows. Without a slot list you get a building sized for your items.

There is a filled-in [template](templates/pre-slot-template.xlsx) too. Tried with 10,000 items and a million order lines.

## How it works

Orders are grouped into the trips a picker walks. A plan is judged by the seconds of work those trips create:

| Work | How it is measured |
|---|---|
| Walking | The length of every trip under the chosen routing rule |
| Reaching | Extra time for picks below or above easy reach, doubled for heavy items |
| Refilling | Trips to restock each slot, from how many units really fit in it and how that rack is loaded. Flow racks are loaded from an aisle behind them, which takes floor space |
| Waiting | Time lost when two pickers need the same bay, or when a truck is refilling it. Racks loaded from behind keep the trucks out of the way. In zone picking, the time people stand idle because another zone has more to do |
| Passing | Zone picking only: taking a tote off the conveyor and putting it back |

The optimizer tries single moves and swaps and always takes the one that saves the most after paying for the move. Every candidate is measured on the actual trips it changes, so items that are ordered together end up near each other without a separate rule. The walk is judged partly on what a slot adds to an ordinary trip, so the plan does not lean too hard on the trips it happened to see. A fast seller can also take a second slot beside its first when the saved refills are worth it. An empty building gets a longer search from the better of two ABC plans, and one click gives it another minute. Size, weight, zone and lift-height limits are never broken.

**Results are checked on days the plan has not seen.** The last few days of orders are held back and the savings on the page come from those days, not from the days used to make the plan.

### Is it realistic?

The page puts its own numbers next to published ones, for the made-up companies and for your data, under How sure is this?

| | Distributor | Online shop | Grocer | Published |
|---|---|---|---|---|
| Lines a picker does an hour, today | 113 | 101 | 94 | [50 to 190](https://www.mwpvl.com/html/order_pick_technologies.html) with a handheld scanner, [75 to 110](https://mwpvl.com/MWPVL_International_-_Options_to_Improve_Productivity_at_Your_Piece_Pick_Distribution_Center.pdf) from a cart |
| Picking time spent walking, today | 50% | 56% | 56% | [55%](https://www2.isye.gatech.edu/~spyros/courses/IE6202/Fall-2002/Bartholdi-Hackman.pdf) |
| Walking saved by better slots | 13% | 22% | 11% | [8%](https://cris.unibo.it/bitstream/11585/740559/5/PP%20Warehousing%20process%20performance.pdf), [up to 15%](https://link.springer.com/content/pdf/10.1007/s10696-021-09423-w.pdf) and [24%](https://ctl.mit.edu/publications/minimizing-picker-travel-distance-through-inventory-slotting-optimization) in three studies of real warehouses |

**Tried on real orders.** The public data set [Online Retail II](https://archive.ics.uci.edu/dataset/502/online+retail+ii) holds the invoices of a UK gift shop (Chen, D., 2012, UCI Machine Learning Repository, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)). Open them under Your data, or drop the [19,999 rows that Amazon hosts](https://sagemaker-sample-files.s3.amazonaws.com/datasets/tabular/online_retail/online_retail_II_20k.csv) on the page as they are: 783 orders for 2,401 products over 8 days, with returns and postage lines left out. The file has no sizes, so the page asks what the items are like. On two days the plan had not seen, it needs less labor than two other ways to fill the same new building:

| Items | Than the ABC plan | Than shelves in the order of the item numbers |
| --- | --- | --- |
| Small, 6 × 4 × 2 inches | 2% to 3% less | 4% to 5% less |
| Boxes, 9 × 6 × 4 inches | 2% less | 10% less |
| Full cases, 14 × 10 × 8 inches | 4% less | 45% less |

The bigger decision there is the building itself. The one the page suggests puts each item in the kind of rack where floor, rack and refills cost least. For the small items it comes within 6% of the cheapest building the search finds, and costs about half as much over five years as one laid out by rules of thumb.

A second set comes straight from a warehouse: the [picking data of a footwear maker](https://data.mendeley.com/datasets/pf2w725pw3/1) (Furlan de Assis, R., 2024, Mendeley Data, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)), 32,632 orders over 178 days. Drop its `Customer_Order.csv` on the page as it is. One code stands for all sizes of a shoe there, so the page makes each of the 2,517 sizes an item of its own. On the last three days, which the plan had not seen, it needs about 5% less labor than the ABC plan, and 9% to 18% less than item numbers in order, depending on the box size you choose.

The same data shows today's floor. Drop `Picking_Wave.csv` and `Storage_Location.csv` together, and set 178 working days. The page puts 2,261 of the 2,454 sizes at the slot each was picked from most, often several to a slot, and leaves out the top two levels and seven aisles, because next to nothing is picked there. Then it finds a floor that is mostly in good order: 38 moves for small items or 112 for hand-sized boxes save 2% to 4% of the labor and pay back in about 45 working days, while sorting everything by sales would take 2,454 moves and cost more than it saves in a year. If they were full cases, refills would weigh more and 343 moves would save 16%. 2,070 of the sizes were picked from more than one slot there, which the page points out, so read this as a test of the page, not as advice for that warehouse.

A back test on that floor: the page planned from the first 158 days alone, and the orders of the next 20 working days then went into "Did it work?".

| What is mostly picked there, assumed | The plan promised | The moves saved on the 20 days after |
|---|---|---|
| Small items | 23 minutes a day | 19 minutes |
| Boxes you can hold in one hand | 27 minutes a day | 31 minutes |
| Full cases | 3.7 hours a day | 4.5 hours |

Those are real orders and real slots, but the hours are the model's, not a stopwatch on the crew. `node tools/backtest.js Picking_Wave.csv Customer_Order.csv` makes the two files to repeat it, next to `Storage_Location.csv`.

<details><summary><b>Good to know: what is assumed, and what is left out</b></summary>

- Matching the page to your crew's real pace adds the missing seconds to every line on both plans, so it does not make the savings bigger.
- The page opens in 2D on every computer. In 3D, where the page measures that 3D runs slowly, it lowers the sharpness while things move, and a paused picture is always sharp. Where it runs well, nothing is left out.
- The three companies are made up. Their time standards and costs are planning assumptions you can change, not quotes.
- Labor starts at $27 an hour, about the U.S. average for this work: [$18.27 pay for stockers and order fillers](https://www.bls.gov/oes/2023/May/oes537065.htm) (May 2023) plus benefits, which are [31.3% of the cost of labor](https://www.bls.gov/news.release/archives/ecec_12162026.pdf) in transportation and material moving. Put in your own.
- In another currency the U.S. planning numbers are converted at the [average rate of November 2026](https://www.federalreserve.gov/releases/g5/current/) from the Federal Reserve. What you type in yourself is kept as typed.
- Saved hours only become money as less overtime, fewer temps or more orders with the same crew. The brief says so too.
- Rack prices per bay and refill times are planning assumptions too. You can change them under Rules and costs.
- Rent, used only to compare new buildings, starts at $11 a square foot a year. That is about the average asked for U.S. industrial space in the third quarter of 2026, [$11.16 net](https://www.cbre.com/insights/figures/q3-2026-us-industrial-and-logistics-market-report). It counts the pick area, not docks or offices.
- Pallet racks hold reserve pallets above the pick slots, so a building with fewer of them needs that room elsewhere. The comparison counts it, at 12 square feet and a sixth of a rack bay for each pallet. How much stock there is starts at 28 days of sales, the [1.33 months](https://stockanalysis.com/news/us-business-inventories-october-2026/) U.S. businesses held in October 2026.
- With your own data, the crew and the number of orders picked together start as guesses from your volumes. Set what you really use under Crew and demand.
- An item can have one or two pick slots. The second is always next to the first, so the walk stays the same.
- A new item's order lines are spread at random over the orders of the same days, because nobody knows yet what it will be bought with.
- Keeping families together is a preference. An item may leave its family's aisle when staying would cost more than a few seconds for every pick.
- Pickers walk a building with one front and one back cross-aisle, and a third one in the middle if you set it under Building. In the three made-up companies, counting by picks, the middle one cuts labor by 3% to 5%, but takes 14 ft more floor. At $11 a square foot, the building that costs least has one for the grocer, not for the distributor, and for the online shop it hardly matters.
- Zones are cut once, around the plan you start from, and both plans use them. A zone plan is made for one crew size.

</details>

## Run it

Open `index.html`. To change the tool, edit `src/` and rebuild:

```bash
node build.js    # writes index.html and the template
npm test         # Node 20 or newer, no packages to install
npm run test:browser   # needs the playwright package
```

The tests check, among other things, that the ABC segments add up and change with what counts as fast, that counting pallets brings the volume closer to the doors, that every listed move saves what it says, that no plan breaks a limit, that changing one aisle's racks leaves the others alone, that the cost given for another slot is what the plan would really change by, that no two pickers ever share a bay, that the simulated wait in zone picking matches the estimate, that the story ends in exactly the plan on the page, that only a slow computer gets a lighter 3D picture, that the day-by-day savings add up to the total, that the money in the brief adds up and its PDF opens in any reader, that odd setups still give a legal plan, and that the optimizer lands within 2% of the best answer on a case small enough to try every plan. On every change GitHub also opens the page in the engines of Chrome, Firefox and Safari and walks through it: every tab, 3D, the downloads, a file of one's own, saved work and a phone. The page was also checked with axe-core on desktop and phone, in every tab and menu: nothing against WCAG 2.1 A or AA was found.

<details><summary><b>What is in each file</b></summary>

| File | What it holds |
|---|---|
| `src/engine.js` | Building, fit rules, routing, the optimizer and the simulated day |
| `src/analyze.js`, `src/analytics.js` | The industries and what the orders say about the products, and the page that shows it |
| `src/wizard.js` | The setup steps, the color menu and the line that says what you are looking at |
| `src/worker.js` | Runs the engine off the page's main thread |
| `src/files.js`, `src/xlsx.js` | Reading and writing Excel and text files |
| `src/match.js` | Recognizing columns, units, dates and location codes |
| `src/data.js` | Turning files into items, orders and slots, with every problem listed |
| `src/shop.js`, `tools/shop.js` | The real orders in the page, and the script that made them from the public file |
| `tools/backtest.js` | Cuts the footwear warehouse's picks into before and after, for the back test |
| `src/work.js` | Saving your work to a file and checking it on the way back |
| `src/units.js` | Money and measures as the reader wants them |
| `src/view2d.js`, `src/view3d.js` | The two live views |
| `src/film.js`, `src/story.js` | Which box flies where and when, and the story made from it |
| `src/case.js`, `src/pdf.js` | The money day by day and who makes which move, and a small PDF writer |
| `src/books.js` | The business case in Excel, with its formulas and the small calculator that checks them |
| `src/decide.js`, `src/sheets.js`, `src/proof.js` | The decision with its brief, the sheets for the floor, and whether the moves worked |
| `src/racks.js` | Drawings of the rack types and of one bay from the front |
| `src/app.js`, `src/upload.js`, `src/tour.js`, `src/page.html`, `src/style.css` | The page, its upload window and the walk-through |
| `src/sample.js` | The three made-up companies |
| `vendor/three.min.js` | three.js (MIT), used for the 3D view |

</details>
