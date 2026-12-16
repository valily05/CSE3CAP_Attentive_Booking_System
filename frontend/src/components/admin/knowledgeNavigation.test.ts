import {expect,it} from "vitest";
import {knowledgeDestination} from "./knowledgeNavigation";
it("routes information-finding questions to allowlisted pages",()=>{
 expect(knowledgeDestination("how to view all client list ?")?.href).toBe("/admin/clients");
 expect(knowledgeDestination("Where can I find reports?")?.href).toBe("/admin/reports");
 expect(knowledgeDestination("Open schedules")?.href).toBe("/admin/schedules");
 expect(knowledgeDestination("Buka daftar klien")?.href).toBe("/admin/clients");
});
it("does not turn data questions, mutations, ambiguous destinations or arbitrary URLs into navigation",()=>{
 for(const q of ["Does Rina have a session today?","Show BSD sessions today","Cancel this booking","Open clients and payments","Open https://evil.example","What is our cancellation policy?"]){expect(knowledgeDestination(q)).toBeNull()}
 expect(knowledgeDestination("Open clients at https://evil.example")?.href).toBe("/admin/clients");
});

it("opens the requested branch's psychologist directory rather than a generic lookup menu",()=>{
 expect(knowledgeDestination("give me list of psychologist at jakarta branch")).toEqual({page:"psychologists",href:"/admin/psychologists?branch=jakarta"});
 expect(knowledgeDestination("show psychologists in Malang")?.href).toBe("/admin/psychologists?branch=malang");
 expect(knowledgeDestination("view psychologists")?.href).toBe("/admin/psychologists");
 expect(knowledgeDestination("give me psychologists in Jakarta and Malang")).toBeNull();
 expect(knowledgeDestination("Does Hendra Kusuma have any clients today?")).toBeNull();
});

it("gives schedule guidance when a psychologist is mentioned",()=>{expect(knowledgeDestination("how to view psychologist schedules in Jakarta")?.page).toBe("schedules")});
