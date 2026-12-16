import {expect,it} from "vitest";
import {screen} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {renderWithIntl} from "@/test/render";
import {AdminCharts} from "./AdminCharts";
const totals={Sessions:4,Attended:2,NoShows:1,Cancellations:1,NoShowRate:33.3};
it("lets admins inspect donut segments and bar values",async()=>{
 renderWithIntl(<AdminCharts days={[]} report={{totals,byService:{demo:totals},byPlace:{online:totals}}} catalog={{locations:[],services:[{id:"demo",name:"Demo counseling",lengthMinutes:60,ageGroup:"adult",active:true}]}} month="2026-12"/>);const user=userEvent.setup();await user.click(screen.getByRole("tab",{name:"Session outcomes"}));await user.click(screen.getByRole("button",{name:"Completed: 2"}));expect(screen.getByRole("button",{name:"Completed: 2"})).toHaveAttribute("aria-pressed","true");await user.click(screen.getByRole("tab",{name:"Sessions by service"}));await user.click(screen.getByRole("button",{name:/Demo counseling/}));expect(screen.getByRole("tooltip")).toHaveTextContent("Demo counseling: 4");
});
it("groups physical branches as one in-person type",async()=>{const group=(sessions:number)=>({...totals,Sessions:sessions,Attended:0,NoShows:0,Cancellations:0});renderWithIntl(<AdminCharts days={[]} report={{totals:group(9),byService:{},byPlace:{online:group(4),first:group(2),second:group(3)}}} catalog={{locations:[],services:[]}} month="2026-12"/>);await userEvent.click(screen.getByRole("tab",{name:"Sessions by type"}));expect(screen.getByRole("button",{name:/In-person session.*5/})).toBeInTheDocument();expect(screen.getByRole("button",{name:/Online.*4/})).toBeInTheDocument()});
