import {describe,it,expect} from "vitest";
import {screen} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {renderWithIntl} from "@/test/render";
import {BookingHeatmap} from "./BookingHeatmap";

describe("Booking heatmap",()=>{
 it("shows real counts and reveals the selected hour on hover and keyboard focus",async()=>{
  const cells=Array.from({length:7},()=>Array<number>(24).fill(0));cells[0][10]=6;cells[6][23]=2;
  renderWithIntl(<BookingHeatmap cells={cells}/>);
  const busy=screen.getByRole("button",{name:"Mon, 10:00 to 11:00: 6 sessions"});
  expect(busy).toHaveAttribute("data-level","4");
  await userEvent.hover(busy);
  expect(screen.getByRole("status")).toHaveTextContent("Mon, 10:00 to 11:00: 6 sessions");
  const late=screen.getByRole("button",{name:"Sun, 23:00 to 24:00: 2 sessions"});
  late.focus();
  expect(await screen.findByText("Sun, 23:00 to 24:00: 2 sessions")).toBeInTheDocument();
 });
 it("shows an honest empty state without invented activity",()=>{
  renderWithIntl(<BookingHeatmap cells={[]}/>);
  expect(screen.getByRole("status")).toHaveTextContent("No sessions in this period.");
  expect(screen.getAllByRole("button").every(cell=>cell.dataset.level==="0")).toBe(true);
 });
});
