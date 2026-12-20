import type {UrgentRequest} from './types';
export function urgentNextAction(request:UrgentRequest){
 const w=request.workflow;
 if(request.status==='CANCELLED')return 'cancelled';
 if(request.status==='COMPLETED')return 'completed';
 if(!w.appointmentId)return 'chooseSession';
 if(request.sessionType==='onsite'&&!w.checkedInAt)return 'checkIn';
 if(request.sessionType==='online'&&!w.meetingLinkSentAt)return 'sendMeeting';
 return 'awaitPsychologist';
}
export function urgentProgressSteps(request:UrgentRequest){
 const w=request.workflow;
 const steps=[{key:'received',done:true},{key:'scheduled',done:Boolean(w.appointmentId)},...(request.sessionType==='onsite'?[{key:'arrived',done:Boolean(w.checkedInAt)}]:[{key:'meeting',done:Boolean(w.meetingLinkSentAt)}]),{key:'completed',done:request.status==='COMPLETED'}];
 const next=urgentNextAction(request);
 const currentKey=({chooseSession:'scheduled',checkIn:'arrived',sendMeeting:'meeting'} as Record<string,string>)[next];
 return steps.map(step=>({...step,current:!['CANCELLED','COMPLETED'].includes(request.status)&&step.key===currentKey&&!step.done}));
}