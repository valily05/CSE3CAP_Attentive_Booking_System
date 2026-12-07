export function makeCsv(rows:(string|number)[][]){
 return '\uFEFF'+rows.map(row=>row.map(value=>{let text=String(value);if(typeof value==='string'&&/^[\s]*[=+@\-]/.test(text))text="'"+text;return '"'+text.replaceAll('"','""')+'"'}).join(',')).join('\r\n');
}
export function downloadCsv(rows:(string|number)[][],filename:string){const url=URL.createObjectURL(new Blob([makeCsv(rows)],{type:'text/csv;charset=utf-8;'}));const a=document.createElement('a');a.href=url;a.download=filename;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000)}
