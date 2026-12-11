import {describe,it,expect} from 'vitest';
import {screen,waitFor} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {http,HttpResponse} from 'msw';
import {server} from '@/test/server';
import {renderWithIntl} from '@/test/render';
import {AdminBranchContext} from './AdminBranch';
import {DashboardAttention} from './DashboardAttention';
import {AdminOverview} from './AdminOverview';
const item={code:'ATT1234',clientName:'Rina',kind:'waiting',start:null,submittedAt:'2026-12-05T01:00:00Z',waitingMinutes:45};
describe('dashboard attention',()=>{
 it('loads branch-scoped actions and preserves the branch in links',async()=>{let location='';server.use(http.get('*/api/admin/attention',({request})=>{location=new URL(request.url).searchParams.get('location')||'';return HttpResponse.json({items:[item],total:1,waitWarningMinutes:30})}));renderWithIntl(<AdminBranchContext.Provider value="bsd"><DashboardAttention/></AdminBranchContext.Provider>);expect(await screen.findByText('Overdue priority request')).toBeInTheDocument();expect(location).toBe('bsd');expect(screen.getByRole('link',{name:/Review request/})).toHaveAttribute('href','/admin/urgent-requests/ATT1234?branch=bsd');expect(screen.getByText('Waiting 45 min')).toBeInTheDocument()});
 it('shows retry on failure rather than falsely reporting a clear queue',async()=>{let fail=true;server.use(http.get('*/api/admin/attention',()=>fail?HttpResponse.json({error:'internal'},{status:500}):HttpResponse.json({items:[],total:0,waitWarningMinutes:30})));renderWithIntl(<DashboardAttention/>);expect(await screen.findByRole('alert')).toBeInTheDocument();expect(screen.queryByText('Nothing needs attention')).not.toBeInTheDocument();fail=false;await userEvent.click(screen.getByRole('button',{name:'Try again'}));expect(await screen.findByText('Nothing needs attention')).toBeInTheDocument()});
 it('loads booking insights and preserves the Reports shortcut',async()=>{const paths:string[]=[];server.use(http.get('*/api/*',({request})=>{const u=new URL(request.url);paths.push(u.pathname);if(u.pathname==='/api/catalog')return HttpResponse.json({services:[],locations:[]});if(u.pathname==='/api/psychologists')return HttpResponse.json({psychologists:[]});if(u.pathname==='/api/admin/attention')return HttpResponse.json({items:[],total:0});if(u.pathname==='/api/admin/urgent-requests')return HttpResponse.json({requests:[],counts:{PENDING:0}});if(u.pathname==='/api/admin/reports')return HttpResponse.json({totals:{Sessions:0,Attended:0,NoShows:0,Cancellations:0,NoShowRate:0},byService:{},byPlace:{}});if(u.pathname==='/api/admin/bookings')return HttpResponse.json({bookings:[]});return HttpResponse.json({error:'not_found'},{status:404})}));renderWithIntl(<AdminOverview/>);expect(await screen.findByRole('link',{name:/Open Reports/})).toHaveAttribute('href','/admin/reports');await waitFor(()=>expect(paths).toContain('/api/admin/bookings'));expect(paths).toContain('/api/admin/reports')});
});
