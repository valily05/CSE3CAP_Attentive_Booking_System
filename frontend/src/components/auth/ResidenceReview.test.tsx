import {expect,it,vi,beforeEach} from "vitest";
import {screen,waitFor} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {http,HttpResponse} from "msw";
import {server} from "@/test/server";
import {renderWithIntl} from "@/test/render";
import {ResidenceReview} from "./ResidenceReview";
const {replace}=vi.hoisted(()=>({replace:vi.fn()}));
vi.mock("next/navigation",()=>({useRouter:()=>({replace})}));
const residence={email:"fictional-client@example.test",country:"ID",otherCountry:"",city:"Jakarta",timeZone:"Asia/Jakarta"};
beforeEach(()=>{replace.mockClear();localStorage.clear();server.use(http.get("*/api/me/residence",()=>HttpResponse.json(residence)))});
it("saves residence and goes straight home without a success screen",async()=>{
 let payload:unknown;server.use(http.put("*/api/me/residence",async({request})=>{payload=await request.json();return new HttpResponse(null,{status:204})}));renderWithIntl(<ResidenceReview/>);const user=userEvent.setup();await user.click(await screen.findByRole("button",{name:"Save residence details"}));await waitFor(()=>expect(replace).toHaveBeenCalledWith("/"));expect(payload).toEqual({country:"ID",otherCountry:"",city:"Jakarta",timeZone:"Asia/Jakarta"});expect(screen.queryByText("Residence updated")).not.toBeInTheDocument();expect(screen.queryByRole("link",{name:"View my bookings"})).not.toBeInTheDocument();
});
it("keeps the residence form open if saving fails",async()=>{
 server.use(http.put("*/api/me/residence",()=>HttpResponse.json({error:"internal"},{status:500})));renderWithIntl(<ResidenceReview/>);const user=userEvent.setup();await user.click(await screen.findByRole("button",{name:"Save residence details"}));expect(await screen.findByRole("alert")).toBeInTheDocument();expect(replace).not.toHaveBeenCalled();
});
it("returns home when keeping the current residence",async()=>{renderWithIntl(<ResidenceReview/>);expect(await screen.findByRole("link",{name:"Keep my current details"})).toHaveAttribute("href","/")});