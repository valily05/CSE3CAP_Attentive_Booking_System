import {describe,it,expect} from 'vitest';
import type {UrgentRequest} from './types';
import {urgentNextAction} from './progress';
const base={status:'PENDING',sessionType:'online',workflow:{}} as UrgentRequest;
describe('urgent next action',()=>{
 it('follows online contact, booking, meeting and readiness progress',()=>{expect(urgentNextAction(base)).toBe('receiveCode');const request={...base,workflow:{...base.workflow,whatsappReceivedAt:'now'}};expect(urgentNextAction(request)).toBe('chooseSession');request.workflow.appointmentId='b1';expect(urgentNextAction(request)).toBe('sendMeeting');request.workflow.meetingLinkSentAt='now';expect(urgentNextAction(request)).toBe('joinMeeting');request.workflow.joinedAt='now';expect(urgentNextAction(request)).toBe('checkReadiness');request.workflow.readiness='ready';expect(urgentNextAction(request)).toBe('ready')});
 it('keeps in-person steps and terminal states distinct',()=>{const request={...base,sessionType:'onsite' as const,workflow:{...base.workflow,appointmentId:'b1'}};expect(urgentNextAction(request)).toBe('checkIn');request.workflow.checkedInAt='now';expect(urgentNextAction(request)).toBe('checkReadiness');expect(urgentNextAction({...request,status:'CANCELLED'})).toBe('cancelled');expect(urgentNextAction({...request,status:'COMPLETED'})).toBe('completed')});
});
