import {expect,it} from "vitest";
import {http,HttpResponse} from "msw";
import {screen,within} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {server} from "@/test/server";
import {renderWithIntl} from "@/test/render";
import {KnowledgeAssistantWidget} from "./KnowledgeAssistantWidget";

it("opens from the launcher, hides on Escape and keeps a minimized draft",async()=>{
 server.use(http.get("*/api/admin/knowledge/status",()=>HttpResponse.json({enabled:true})),http.get("*/api/admin/knowledge/documents",()=>HttpResponse.json({documents:[]})),http.get("*/api/admin/knowledge/system",()=>HttpResponse.json({sources:[]})),http.get("*/api/admin/knowledge/conversations",()=>HttpResponse.json({conversations:[]})));
 renderWithIntl(<KnowledgeAssistantWidget/>);const user=userEvent.setup();expect(screen.queryByRole("dialog")).not.toBeInTheDocument();const launcher=screen.getByRole("button",{name:"Knowledge assistant"});await user.click(launcher);
 const panel=await screen.findByRole("dialog",{name:"Knowledge assistant"});expect(within(panel).queryByText("Approved sources only")).not.toBeInTheDocument();const input=within(panel).getByLabelText("Your question");await user.type(input,"A draft question");await user.keyboard("{Escape}");expect(screen.queryByRole("dialog")).not.toBeInTheDocument();expect(launcher).toHaveFocus();await user.click(launcher);expect(screen.getByLabelText("Your question")).toHaveValue("A draft question");
});
