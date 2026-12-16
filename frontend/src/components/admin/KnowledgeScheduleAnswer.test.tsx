import {expect,it,vi} from "vitest";
import {screen} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {renderWithIntl} from "@/test/render";
import {KnowledgeScheduleAnswer} from "./KnowledgeScheduleAnswer";

it("asks for missing identity as an inline reply",async()=>{
 const resolve=vi.fn();renderWithIntl(<KnowledgeScheduleAnswer lookup={{query:"",date:"2026-12-14",clients:[]}} disabled={false} onResolve={resolve}/>);const user=userEvent.setup();await user.type(screen.getByLabelText("Client name or email"),"Rina Test");await user.click(screen.getByRole("button",{name:"Continue"}));expect(resolve.mock.calls[0][0]).toEqual({lookupQuery:"Rina Test",lookupDate:"2026-12-14"});
});
it("requires selection between matching names",async()=>{
 const resolve=vi.fn();renderWithIntl(<KnowledgeScheduleAnswer lookup={{query:"Rina",date:"2026-12-14",clients:[{id:"one",name:"Rina Test",email:"one@example.test"},{id:"two",name:"Rina Test",email:"two@example.test"}]}} disabled={false} onResolve={resolve}/>);const user=userEvent.setup();expect(resolve).not.toHaveBeenCalled();await user.click(screen.getByRole("button",{name:/two@example.test/}));expect(resolve.mock.calls[0][0]).toEqual({clientId:"two",lookupDate:"2026-12-14"});
});
it("shows the deterministic schedule result and cancelled status inside chat",()=>{
 renderWithIntl(<KnowledgeScheduleAnswer disabled={false} onResolve={()=>{}} lookup={{query:"Rina",date:"2026-12-14",clients:[],schedule:{client:{id:"one",name:"Rina Test",email:"rina@example.test"},date:"2026-12-14",timeZone:"WIB",checkedAt:"2026-12-14T02:00:00Z",confirmed:0,bookings:[{id:"b1",code:"ATT-DEMO",psychologistName:"Demo Psychologist",serviceName:"Adult counseling",mode:"online",start:"2026-12-14T03:00:00Z",end:"2026-12-14T04:00:00Z",status:"cancelled"}]}}}/>);expect(screen.getByText(/Rina Test has no confirmed sessions/)).toBeInTheDocument();expect(screen.getByText("Cancelled")).toBeInTheDocument();expect(screen.getByText("ATT-DEMO")).toBeInTheDocument();
});

it("shows a psychologist's clients and links to their filtered schedule",()=>{
 renderWithIntl(<KnowledgeScheduleAnswer disabled={false} onResolve={()=>{}} lookup={{subject:"psychologist",query:"Hendra",date:"2026-12-14",clients:[],schedule:{client:{id:"",name:"",email:""},psychologist:{id:"psy1",name:"Hendra Kusuma",email:"",role:"psychologist"},date:"2026-12-14",timeZone:"WIB",checkedAt:"2026-12-14T02:00:00Z",confirmed:1,bookings:[{id:"b1",code:"ATT-DEMO",clientName:"Demo Client",psychologistName:"Hendra Kusuma",branchName:"BSD",serviceName:"Adult counseling",mode:"online",start:"2026-12-14T03:00:00Z",end:"2026-12-14T04:00:00Z",status:"confirmed"}]}}}/>);
 expect(screen.getByText(/Psychologist Hendra Kusuma has 1 confirmed session/)).toBeInTheDocument();expect(screen.getByText("Client: Demo Client")).toBeInTheDocument();expect(screen.getByRole("link",{name:/View psychologist schedule/})).toHaveAttribute("href","/admin/schedules?date=2026-12-14&psychologist=psy1");
});
