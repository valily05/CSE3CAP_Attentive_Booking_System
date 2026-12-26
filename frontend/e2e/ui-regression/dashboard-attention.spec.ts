import {test,expect} from '@playwright/test';
const origin='http://127.0.0.1:3003';
test('dashboard keeps the urgent overview without duplicate attention or detailed charts',async({page})=>{
 await page.context().addCookies([{name:'cc_session',value:'fixture',url:origin}]);const analytics:string[]=[],attentionRequests:string[]=[],urgentScopes:string[]=[];
 await page.route('**/api/**',async route=>{const u=new URL(route.request().url()),p=u.pathname;
 if(p==='/api/auth/me')return route.fulfill({json:{role:'admin',name:'Admin',email:'admin@example.com'}});
 if(p==='/api/catalog')return route.fulfill({json:{services:[],locations:[{id:'bsd',name:'BSD',active:true},{id:'jakarta',name:'Jakarta',active:true}]}});
 if(p==='/api/psychologists')return route.fulfill({json:{psychologists:[]}});
 if(p==='/api/admin/bookings')return route.fulfill({json:{bookings:[]}});
 if(p==='/api/admin/urgent-requests'){urgentScopes.push(u.searchParams.get('location')||'');return route.fulfill({json:{requests:[],counts:{PENDING:0}}})}
 if(p==='/api/admin/attention'){attentionRequests.push(p);return route.fulfill({json:{items:[],total:0}})}
 if(p==='/api/admin/reports'){analytics.push(p);return route.fulfill({json:{totals:{Sessions:0,Attended:0,NoShows:0,Cancellations:0,NoShowRate:0},byPsychologist:{},byPlace:{},byService:{}}})}
 return route.fulfill({json:{items:[],entries:[],clients:[]}})
 });
 await page.goto('/admin');await expect(page.getByRole('heading',{name:'Priority requests',exact:true})).toBeVisible();await expect(page.getByRole('heading',{name:'Needs attention',exact:true})).toHaveCount(0);expect(attentionRequests).toHaveLength(0);expect(analytics).toHaveLength(0);await expect(page.getByRole('heading',{name:'Bookings trend',exact:true})).toHaveCount(0);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);await page.screenshot({path:'../../attentive-test-results/dashboard-focused-'+page.viewportSize()!.width+'.png',fullPage:true});
 await page.getByRole('combobox',{name:'View branch',exact:true}).click();await page.getByRole('option',{name:/BSD/}).click();await expect.poll(()=>urgentScopes.at(-1)).toBe('bsd');await expect(page.getByRole('heading',{name:'Needs attention',exact:true})).toHaveCount(0);
 await page.getByRole('link',{name:/Open Reports/}).click();await expect(page).toHaveURL(/\/admin\/reports\?branch=bsd/);await expect.poll(()=>analytics.length).toBeGreaterThan(0)
});
