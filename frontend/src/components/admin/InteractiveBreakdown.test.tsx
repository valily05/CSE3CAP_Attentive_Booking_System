import {it,expect} from "vitest";
import {screen} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {renderWithIntl} from "@/test/render";
import {InteractiveBreakdown} from "./InteractiveBreakdown";
it("inspects psychologist outcomes and filters the shared legend",async()=>{const user=userEvent.setup();renderWithIntl(<InteractiveBreakdown title="Psychologists" locale="en" rows={[{key:"a",name:"Test psychologist",totals:{Sessions:4,Attended:2,NoShows:1,Cancellations:1,NoShowRate:33}}]}/>);await user.click(screen.getByRole("button",{name:"Test psychologist"}));expect(screen.getByRole("tooltip")).toHaveTextContent("Attended2");await user.click(screen.getByRole("button",{name:"Attended"}));expect(screen.getByRole("button",{name:"Attended"})).toHaveAttribute("aria-pressed","false")});
