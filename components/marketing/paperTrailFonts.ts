import { Bricolage_Grotesque, Caveat } from "next/font/google";

const display = Bricolage_Grotesque({
  subsets: ["latin"],
  axes: ["opsz"],
  variable: "--display",
});
const hand = Caveat({ subsets: ["latin"], weight: "700", variable: "--hand" });

export const paperTrailFonts = `${display.variable} ${hand.variable}`;
