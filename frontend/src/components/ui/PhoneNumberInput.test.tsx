import {useState} from "react";
import {screen} from "@testing-library/react";
import {renderWithIntl as render} from "@/test/render";
import userEvent from "@testing-library/user-event";
import {describe,it,expect,vi} from "vitest";
import {PhoneNumberInput,contactPhoneNumber} from "./PhoneNumberInput";

describe("phone number entry",()=>{
 it("reports rejected letters while keeping the field numeric",async()=>{
  const rejected=vi.fn(),user=userEvent.setup();render(<PhoneNumberInput aria-label="Phone" onRejectedInput={rejected}/>);
  await user.type(screen.getByRole("textbox",{name:"Phone"}),"a8");
  expect(rejected).toHaveBeenCalledTimes(1);expect(screen.getByRole("textbox",{name:"Phone"})).toHaveValue("8");
 });
 it("keeps controlled typing and pasted text numeric",async()=>{
  function Form(){const[value,setValue]=useState("");return <PhoneNumberInput aria-label="Phone" value={value} onChange={e=>setValue(e.target.value)}/>}
  const user=userEvent.setup();render(<Form/>);const input=screen.getByRole("textbox",{name:"Phone"});
  await user.type(input,"ab812+34-56");expect(input).toHaveValue("8123456");
  await user.clear(input);await user.paste("(0812) 345-6789 ext abc");expect(input).toHaveValue("08123456789");
  await user.keyboard("{Backspace}");expect(input).toHaveValue("0812345678");
 });
 it("submits digits from uncontrolled inputs while preserving international contact formats",async()=>{
  const user=userEvent.setup();render(<form aria-label="Contact"><PhoneNumberInput name="phone" aria-label="Phone"/></form>);
  const input=screen.getByRole("textbox",{name:"Phone"});await user.click(input);await user.paste("+65 8123-4567");
  const digits=String(new FormData(screen.getByRole("form") as HTMLFormElement).get("phone"));expect(digits).toBe("6581234567");expect(contactPhoneNumber(digits)).toBe("+6581234567");expect(contactPhoneNumber("081234567890")).toBe("081234567890");
 });
 it("rejects invalid country formats, revalidates country changes, and keeps empty optional numbers valid",async()=>{
  function Form(){const[country,setCountry]=useState<"SG"|"ID">("SG");return <><PhoneNumberInput country={country} aria-label="Phone"/><button onClick={()=>setCountry("ID")}>Indonesia</button></>}
  const user=userEvent.setup();render(<Form/>);const input=screen.getByRole("textbox",{name:"Phone"}) as HTMLInputElement;
  expect(input.checkValidity()).toBe(true);expect(input).toHaveAttribute("data-phone-valid","false");await user.type(input,"12345678");expect(input.checkValidity()).toBe(false);expect(input).toHaveAttribute("data-phone-valid","false");expect(input.validationMessage).toContain("valid phone number");
  await user.clear(input);await user.type(input,"81234567");expect(input.checkValidity()).toBe(true);expect(input).toHaveAttribute("data-phone-valid","true");
  await user.click(screen.getByRole("button",{name:"Indonesia"}));expect(input.checkValidity()).toBe(false);
  await user.clear(input);expect(input.checkValidity()).toBe(true);expect(input).toHaveAttribute("data-phone-valid","false");
 });
});
