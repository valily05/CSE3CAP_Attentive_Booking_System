import type {UrgentRequest} from './types';
export function urgentNextAction(request:UrgentRequest){
 const w=request.workflow;if(request.status==='CANCELLED')return 'cancelled';if(request.status==='COMPLETED')return 'completed';
 if(!w.appointmentId)return request.sessionType==='online'&&!w.whatsappReceivedAt?'receiveCode':'chooseSession';
 if(request.sessionType==='onsite'&&!w.checkedInAt)return 'checkIn';
 if(request.sessionType==='online'&&!w.meetingLinkSentAt)return 'sendMeeting';
 if(request.sessionType==='online'&&!w.joinedAt)return 'joinMeeting';
 return w.readiness==='ready'?'ready':'checkReadiness';
}
