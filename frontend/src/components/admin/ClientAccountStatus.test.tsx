import {describe,it,expect} from "vitest";
import {screen} from "@testing-library/react";
import {renderWithIntl} from "@/test/render";
import {ClientAccountStatus,accountState} from "./ClientAccountStatus";

describe("Client sign-in status",()=>{
 it.each([
  ["active","Account active"],
  ["verification_pending","Verification pending"],
  ["activation_pending","Activation pending"],
  ["no_account","No sign-in account"],
 ])("renders %s without equating a client record to an active account",(state,label)=>{
  renderWithIntl(<ClientAccountStatus client={{hasAccount:state==="active"||state==="verification_pending",accountStatus:state}}/>);
  expect(screen.getByText(label)).toBeInTheDocument();
 });
 it("keeps compatibility with existing responses",()=>{
  expect(accountState({hasAccount:false})).toBe("no_account");
  expect(accountState({hasAccount:true})).toBe("active");
  expect(accountState({hasAccount:false,accountStatus:"unexpected"})).toBe("no_account");
 });
});
