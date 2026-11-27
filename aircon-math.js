// The aircon's rating (audit 2026-11-23, S1): one rule for Setup, Simulate, the farm's simulation and the device app. Setup
// keeps an aircon's rated input (W) at its rating point, 27 °C / 19 °C wet bulb indoors and 35 °C outdoors; its capacity
// there is BTU_PER_W BTU/h for each W (EER 11.25, COP 3.30: inside the rated 2.81–3.58 of the split units on the cooling
// page, research/lions-mane-cooling.html). Before it the farm's simulation used COP 3 and the device app 3.12, so a 1,000 W
// aircon was simulated as about 1,172 W. No imports: the device app reads it too (restart the device apps when it changes).

export const BTU_PER_W = 11.25;
const BTU_PER_KW = 3412.142; // 1 kW in BTU/h (device/sim-store.js)
export const RATED_COP = (BTU_PER_W * 1000) / BTU_PER_KW; // the heat it moves ÷ the power it draws, at the rating point
export const capacityOfInput = (w) => w * BTU_PER_W; // BTU/h for a rated input in W
export const inputOfCapacity = (btu) => btu / BTU_PER_W; // W for a capacity in BTU/h
