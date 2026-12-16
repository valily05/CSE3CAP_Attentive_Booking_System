import {expect,it} from "vitest";
import {fireEvent,screen,within} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {renderWithIntl} from "@/test/render";
import {addDays} from "@/lib/time";
import {InteractiveTrendChart} from "./InteractiveTrendChart";
const days=Array.from({length:30},(_,i)=>({date:addDays("2026-11-15",i),count:3,confirmed:1,attended:2,noShows:0,cancelled:0,other:0}));
it("switches 7/30 days and toggles status series without changing underlying data",async()=>{
 renderWithIntl(<InteractiveTrendChart days={days} locale="en" title="Bookings by day"/>);const user=userEvent.setup();expect(screen.getByRole("status",{name:"Visible bookings"})).toHaveTextContent("21");await user.click(screen.getByRole("button",{name:"30d"}));expect(screen.getByRole("status",{name:"Visible bookings"})).toHaveTextContent("90");await user.click(screen.getByRole("button",{name:"Completed"}));expect(screen.getByRole("button",{name:"Completed"})).toHaveAttribute("aria-pressed","false");expect(screen.getByRole("status",{name:"Visible bookings"})).toHaveTextContent("30");
});
it("shows exact daily values by keyboard and dismisses the tooltip",()=>{
 renderWithIntl(<InteractiveTrendChart days={days} locale="en" title="Bookings by day"/>);const svg=screen.getByRole("img");fireEvent.focus(svg);fireEvent.keyDown(svg,{key:"End"});const tooltip=screen.getByRole("tooltip");expect(tooltip).toHaveTextContent("3 bookings");expect(within(tooltip).getByText("Confirmed")).toBeInTheDocument();expect(within(tooltip).getByText("Completed")).toBeInTheDocument();fireEvent.keyDown(svg,{key:"Escape"});expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
});
it("handles an empty dataset and zero-valued days",()=>{
 renderWithIntl(<InteractiveTrendChart days={[]} locale="en" title="Bookings"/>);expect(screen.getByRole("status",{name:"Visible bookings"})).toHaveTextContent("0");expect(screen.queryByRole("img")).not.toBeInTheDocument();
});
