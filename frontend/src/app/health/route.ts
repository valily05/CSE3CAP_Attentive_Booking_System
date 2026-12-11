// A lightweight probe: readiness of the database is checked by the API service.
export function GET() {
 return Response.json({status:"ok"},{headers:{"Cache-Control":"no-store"}});
}
