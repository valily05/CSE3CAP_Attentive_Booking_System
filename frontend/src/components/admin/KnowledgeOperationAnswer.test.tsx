import {expect,it,vi} from "vitest";
import {screen} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {renderWithIntl} from "@/test/render";
import {KnowledgeOperationAnswer,type Operation} from "./KnowledgeOperationAnswer";
vi.mock("@/lib/useApi",()=>({useApi:()=>({data:{locations:[]}})}));
const base:Operation={operation:"branch_clients",branch:"bsd",date:"",records:[],more:false,offset:0};
it("supports legacy association prompts without assigning client ownership",async()=>{
 const resolve=vi.fn();renderWithIntl(<KnowledgeOperationAnswer result={{...base,needs:"association"}} disabled={false} onResolve={resolve}/>);expect(screen.getByText(/Residence and booking location/)).toBeInTheDocument();await userEvent.click(screen.getByRole("button",{name:"Yes, clients with branch bookings"}));expect(resolve.mock.calls[0][0]).toMatchObject({operation:"branch_clients",branch:"bsd"});
});
it("paginates branch clients and links to the real client page",async()=>{
 const resolve=vi.fn();renderWithIntl(<KnowledgeOperationAnswer result={{...base,more:true,records:[{id:"c1",name:"Demo Client",detail:"demo@example.test"}]}} disabled={false} onResolve={resolve}/>);expect(screen.getByRole("link",{name:"View client"})).toHaveAttribute("href","/admin/clients/c1");await userEvent.click(screen.getByRole("button",{name:"Show more"}));expect(resolve.mock.calls[0][0]).toMatchObject({offset:20});
});
it("links a daily session to its date and booking",()=>{
 renderWithIntl(<KnowledgeOperationAnswer result={{...base,operation:"branch_schedule",date:"2026-12-14",records:[{id:"b1",name:"Demo Client",detail:"Test Psychologist",code:"ATT-DEMO",status:"confirmed",start:"2026-12-14T03:00:00Z"}]}} disabled={false} onResolve={()=>{}}/>);expect(screen.getByRole("link",{name:/View booking/})).toHaveAttribute("href","/admin/schedules?date=2026-12-14&booking=b1");
});

it("previews five branch clients and links to the branch directory",async()=>{
 const records=Array.from({length:8},(_,i)=>({id:String(i),name:`Demo ${i}`,detail:"demo@example.test"}));renderWithIntl(<KnowledgeOperationAnswer result={{...base,records}} disabled={false} onResolve={()=>{}}/>);
 expect(screen.getAllByRole("link",{name:"View client"})).toHaveLength(5);expect(screen.getByRole("link",{name:"View clients"})).toHaveAttribute("href","/admin/clients");await userEvent.click(screen.getByRole("button",{name:"Show more"}));expect(screen.getAllByRole("link",{name:"View client"})).toHaveLength(8);
});
