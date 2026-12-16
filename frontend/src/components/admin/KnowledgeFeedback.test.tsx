import {expect,it} from "vitest";
import {screen} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {http,HttpResponse} from "msw";
import {server} from "@/test/server";
import {renderWithIntl} from "@/test/render";
import {KnowledgeFeedback} from "./KnowledgeFeedback";
it("saves a rating for a specific saved answer without sending its contents",async()=>{
 let body:unknown;server.use(http.put("*/api/admin/knowledge/conversations/c1/feedback",async({request})=>{body=await request.json();return new HttpResponse(null,{status:204})}));renderWithIntl(<KnowledgeFeedback conversationId="c1" index={2}/>);await userEvent.click(screen.getByRole("button",{name:"Helpful answer"}));expect(await screen.findByText("Feedback saved")).toBeInTheDocument();expect(body).toEqual({index:2,helpful:true,reason:""});
});
it("shows a retryable feedback error",async()=>{
 server.use(http.put("*/api/admin/knowledge/conversations/c1/feedback",()=>new HttpResponse(null,{status:500})));renderWithIntl(<KnowledgeFeedback conversationId="c1" index={0}/>);await userEvent.click(screen.getByRole("button",{name:"Not helpful"}));expect(await screen.findByRole("alert")).toHaveTextContent("Feedback could not be saved");
});
