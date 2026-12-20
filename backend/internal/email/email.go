// Package email renders every message the system sends, in the client's
// language. Copy lives in messages/*.json, never in Go code.
//
// Privacy (Scope §13): Data has no field for the service, the reason for
// a visit or anything clinical, so no template can include them.
package email

import (
	"bytes"
	"embed"
	"encoding/json"
	"fmt"
	htmltemplate "html/template"
	"sort"
	"strings"
	"text/template"
	"time"

	"careconnect/internal/domain/wib"
	"careconnect/internal/platform/mail"
)

// Kind names a message.
type Kind string

const (
	AdminInvitation     Kind = "admin_invitation"
	MeetingReady        Kind = "meeting_ready"
	UrgentRecovery      Kind = "urgent_recovery"
	UrgentReceived      Kind = "urgent_received"
	ClientAccess        Kind = "client_access"
	VerifyEmail         Kind = "verify_email"
	ResetPassword       Kind = "reset_password"
	BookingConfirmed    Kind = "booking_confirmed"
	BookingChanged      Kind = "booking_changed"
	BookingCancelled    Kind = "booking_cancelled"
	Reminder            Kind = "reminder"
	FollowUp            Kind = "follow_up"
	StaffBookingChanged Kind = "staff_booking_changed"
	EmailChangeRequest  Kind = "email_change_request"
	EmailChangeNotice   Kind = "email_change_notice"
)

// AllKinds lists every message kind.
var AllKinds = []Kind{AdminInvitation, MeetingReady, VerifyEmail, ResetPassword, BookingConfirmed, BookingChanged, BookingCancelled, Reminder, FollowUp, StaffBookingChanged, UrgentRecovery, UrgentReceived, ClientAccess, EmailChangeRequest, EmailChangeNotice}

// Data fills a template.
type Data struct {
	WhatsAppLink    string
	RequestMode     string
	FirstName       string
	Start           time.Time
	Psychologist    string
	Place           string // location name; empty means online
	Code            string
	Link            string
	AttendLink      string
	UnsubscribeLink string
	SubscribeLink   string
	OldEmail        string
	NewEmail        string
}

//go:embed messages/*.json
var files embed.FS

const fallback = "id"

var catalogs = func() map[string]map[string]string {
	out := map[string]map[string]string{}
	for _, loc := range []string{"id", "en"} {
		raw, err := files.ReadFile("messages/" + loc + ".json")
		if err != nil {
			panic(err)
		}
		m := map[string]string{}
		if err := json.Unmarshal(raw, &m); err != nil {
			panic(fmt.Sprintf("email catalog %s: %v", loc, err))
		}
		out[loc] = m
	}
	return out
}()

// CatalogDiff lists keys present in one catalog but not another.
func CatalogDiff() []string {
	var out []string
	for a, ca := range catalogs {
		for b, cb := range catalogs {
			for k := range ca {
				if _, ok := cb[k]; !ok {
					out = append(out, fmt.Sprintf("%s has %q, %s does not", a, k, b))
				}
			}
		}
	}
	sort.Strings(out)
	return out
}

func catalog(locale string) map[string]string {
	if c, ok := catalogs[locale]; ok {
		return c
	}
	return catalogs[fallback]
}

// Template returns the raw body template (for tests and review).
func Template(locale string, k Kind) string { return catalog(locale)[string(k)+".body"] }

// SubjectTemplate returns the raw subject template (for tests and review).
func SubjectTemplate(locale string, k Kind) string { return catalog(locale)[string(k)+".subject"] }

// Override replaces built-in subject/body strings when non-empty.
type Override struct {
	Subject string
	Body    string
}

type view struct {
	Data
	Date, Time string
}

func run(src string, v any) string {
	t := template.Must(template.New("").Option("missingkey=error").Parse(src))
	var b bytes.Buffer
	if err := t.Execute(&b, v); err != nil {
		panic(err) // templates are fixed at build time and covered by tests
	}
	return b.String()
}

func formatDate(c map[string]string, t time.Time) string {
	t = t.In(wib.Zone)
	return run(c["dateFormat"], map[string]any{
		"Weekday": strings.Split(c["weekdays"], ",")[t.Weekday()],
		"Day":     t.Day(),
		"Month":   strings.Split(c["months"], ",")[t.Month()-1],
		"Year":    t.Year(),
	})
}

func runMaybe(src string, v any) error {
	t, err := template.New("").Option("missingkey=error").Parse(src)
	if err != nil {
		return err
	}
	var b bytes.Buffer
	return t.Execute(&b, v)
}

// ValidateFollowUpTemplate checks admin-edited copy still renders with sample data.
func ValidateFollowUpTemplate(locale, subject, body string) error {
	c := catalog(locale)
	v := view{Data: Data{FirstName: "Adi", SubscribeLink: "https://example.test/sub", UnsubscribeLink: "https://example.test/unsub"}}
	if v.Place == "" {
		v.Place = c["online"]
	}
	if strings.TrimSpace(subject) == "" || strings.TrimSpace(body) == "" {
		return fmt.Errorf("empty follow-up template")
	}
	if err := runMaybe(subject, v); err != nil {
		return fmt.Errorf("subject: %w", err)
	}
	if err := runMaybe(body, v); err != nil {
		return fmt.Errorf("body: %w", err)
	}
	return nil
}

// Render builds the email for kind in locale (falling back to Indonesian).
func Render(locale string, k Kind, d Data, override ...Override) mail.Email {
	c := catalog(locale)
	var ov Override
	if len(override) > 0 {
		ov = override[0]
	}
	subjectSrc := c[string(k)+".subject"]
	bodySrc := c[string(k)+".body"]
	if ov.Subject != "" {
		subjectSrc = ov.Subject
	}
	if ov.Body != "" {
		bodySrc = ov.Body
	}
	v := view{Data: d}
	if !d.Start.IsZero() {
		v.Date = formatDate(c, d.Start)
		v.Time = d.Start.In(wib.Zone).Format("15"+c["timeSeparator"]+"04") + " WIB"
	}
	if v.Place == "" {
		v.Place = c["online"]
	}
	message := mail.Email{Subject: run(subjectSrc, v)}
	bodyText := run(bodySrc, v)
	if k == FollowUp {
		actions := run(c["follow_up.text_actions"], v)
		message.Text = bodyText + "\n\n" + actions + "\n\n" + c["signature"]
	} else {
		message.Text = bodyText + "\n\n" + c["signature"]
	}
	if k == VerifyEmail {
		const layout = `<!doctype html><html><body style="margin:0;background:#f8f4ee;font-family:Arial,sans-serif;color:#14284b"><table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr><td align="center" style="padding:36px 16px"><table role="presentation" width="100%" style="max-width:560px;border:1px solid #e5dccd;border-radius:20px;overflow:hidden;background:#fff" cellspacing="0" cellpadding="0"><tr><td style="padding:30px 36px;background:#14284b;color:#fff;font-size:30px;font-family:Georgia,serif;font-weight:bold">attentive<span style="color:#d6a74d">.</span></td></tr><tr><td style="padding:36px"><p style="font-size:12px;letter-spacing:2px;color:#8c641f">{{.Eyebrow}}</p><h1 style="font-size:28px;line-height:1.25;margin:16px 0">{{.Title}}</h1><p style="font-size:16px;line-height:1.7">{{.Greeting}} {{.Name}},</p><p style="font-size:16px;line-height:1.7;color:#526078">{{.Body}}</p><table role="presentation" cellspacing="0" cellpadding="0" style="margin:28px 0"><tr><td bgcolor="#d6a74d" style="border-radius:9px"><a href="{{.Link}}" target="_self" style="display:inline-block;padding:17px 30px;font-size:16px;font-weight:bold;text-decoration:none;color:#14284b">{{.Button}}</a></td></tr></table><p style="font-size:14px;line-height:1.7;color:#647084">{{.Expiry}}</p><hr style="border:0;border-top:1px solid #ebe4d9;margin:28px 0"><p style="font-size:13px;line-height:1.7;color:#647084">{{.Ignore}}</p><p style="font-size:14px;line-height:1.6">{{.Signoff}}</p></td></tr></table></td></tr></table></body></html>`
		values := map[string]string{"Eyebrow": c["verification.eyebrow"], "Title": c["verification.title"], "Greeting": c["verification.greeting"], "Name": d.FirstName, "Body": c["verification.body"], "Button": c["verification.button"], "Expiry": c["verification.expiry"], "Ignore": c["verification.ignore"], "Signoff": c["verification.signoff"], "Link": d.Link}
		var body bytes.Buffer
		if err := htmltemplate.Must(htmltemplate.New("verification").Parse(layout)).Execute(&body, values); err != nil {
			panic(err)
		}
		message.HTML = body.String()
	}
	if k == ResetPassword {
		const layout = `<!doctype html><html><body style="margin:0;background:#f8f4ee;font-family:Arial,sans-serif;color:#14284b"><table role="presentation" width="100%"><tr><td align="center" style="padding:36px 16px"><table role="presentation" style="width:100%;max-width:560px;border:1px solid #e5dccd;border-radius:20px;overflow:hidden;background:#fff" cellspacing="0" cellpadding="0"><tr><td style="padding:28px 36px;background:#14284b;color:#fff;font-size:30px;font-family:Georgia,serif">attentive<span style="color:#d6a74d">.</span></td></tr><tr><td style="padding:36px"><h1 style="font-size:28px">{{.Title}}</h1><p style="white-space:pre-line;font-size:16px;line-height:1.8;color:#526078">{{.Body}}</p><p><a href="{{.Link}}" target="_self" style="color:#966a1d;font-size:16px">{{.Link}}</a></p><hr style="border:0;border-top:1px solid #ebe4d9;margin:28px 0"><p style="font-size:14px;color:#647084">{{.Signoff}}</p></td></tr></table></td></tr></table></body></html>`
		values := map[string]string{"Title": message.Subject, "Body": strings.ReplaceAll(run(c["reset_password.body"], v), d.Link, ""), "Link": d.Link, "Signoff": c["signature"]}
		var body bytes.Buffer
		if err := htmltemplate.Must(htmltemplate.New("reset").Parse(layout)).Execute(&body, values); err != nil {
			panic(err)
		}
		message.HTML = body.String()
	}
	if k == Reminder {
		const layout = `<html><body style="font-family:Arial,sans-serif;color:#142c52;background:#fbf8f2;padding:24px"><div style="max-width:560px;margin:auto;background:white;padding:28px;border:1px solid #e5dccd;border-radius:16px"><h1 style="font-size:22px">{{.Title}}</h1><p style="white-space:pre-line;line-height:1.8">{{.Body}}</p><p><a href="{{.Attend}}" style="display:inline-block;padding:12px 18px;background:#142c52;color:white;border-radius:8px;text-decoration:none">{{.AttendLabel}}</a> <a href="{{.Change}}" style="display:inline-block;padding:12px 18px;background:#f3e6c9;color:#142c52;border-radius:8px;text-decoration:none">{{.ChangeLabel}}</a></p></div></body></html>`
		bodyText := strings.ReplaceAll(strings.ReplaceAll(run(c["reminder.body"], v), d.AttendLink, ""), d.Link, "")
		// Keep action labels out of the body; the accessible buttons carry them.
		lines := strings.Split(bodyText, "\n")
		if len(lines) >= 2 {
			bodyText = strings.Join(lines[:len(lines)-2], "\n")
		}
		values := map[string]string{"Title": message.Subject, "Body": bodyText, "Attend": d.AttendLink, "Change": d.Link, "AttendLabel": "I will attend", "ChangeLabel": "I need to reschedule"}
		if locale == "id" {
			values["AttendLabel"] = "Saya akan hadir"
			values["ChangeLabel"] = "Ubah jadwal"
		}
		var body bytes.Buffer
		if err := htmltemplate.Must(htmltemplate.New("reminder").Parse(layout)).Execute(&body, values); err != nil {
			panic(err)
		}
		message.HTML = body.String()
	}

	if k == FollowUp {
		const layout = `<!doctype html><html><body style="margin:0;background:#f8f4ee;font-family:Arial,sans-serif;color:#14284b"><table role="presentation" width="100%"><tr><td align="center" style="padding:36px 16px"><table role="presentation" style="width:100%;max-width:560px;border:1px solid #e5dccd;border-radius:20px;overflow:hidden;background:#fff" cellspacing="0" cellpadding="0"><tr><td style="padding:28px 36px;background:#14284b;color:#fff;font-size:30px;font-family:Georgia,serif">attentive<span style="color:#d6a74d">.</span></td></tr><tr><td style="padding:36px"><h1 style="font-size:24px;line-height:1.35;margin:0 0 20px">{{.Title}}</h1><p style="white-space:pre-line;font-size:16px;line-height:1.75;color:#526078;margin:0 0 28px">{{.Body}}</p><table role="presentation" cellspacing="0" cellpadding="0"><tr><td style="padding:0 12px 12px 0"><a href="{{.YesLink}}" target="_self" style="display:inline-block;padding:14px 22px;font-size:15px;font-weight:bold;text-decoration:none;color:#14284b;background:#d6a74d;border-radius:9px">{{.YesLabel}}</a></td><td style="padding:0 0 12px 12px"><a href="{{.NoLink}}" target="_self" style="display:inline-block;padding:14px 22px;font-size:15px;font-weight:bold;text-decoration:none;color:#14284b;background:#e8e0d4;border-radius:9px">{{.NoLabel}}</a></td></tr></table><hr style="border:0;border-top:1px solid #ebe4d9;margin:28px 0"><p style="white-space:pre-line;font-size:14px;line-height:1.6;color:#647084;margin:0">{{.Signoff}}</p></td></tr></table></td></tr></table></body></html>`
		values := map[string]string{
			"Title":    message.Subject,
			"Body":     bodyText,
			"YesLink":  d.Link,
			"NoLink":   d.UnsubscribeLink,
			"YesLabel": c["follow_up.button_yes"],
			"NoLabel":  c["follow_up.button_no"],
			"Signoff":  c["signature"],
		}
		var body bytes.Buffer
		if err := htmltemplate.Must(htmltemplate.New("follow_up").Parse(layout)).Execute(&body, values); err != nil {
			panic(err)
		}
		message.HTML = body.String()
	}

	if k == UrgentReceived || k == MeetingReady {
		const layout = `<!doctype html><html><body style="margin:0;background:#f1f3f6;font-family:Arial,sans-serif;color:#142c52"><table role="presentation" width="100%"><tr><td align="center" style="padding:32px 16px"><table role="presentation" cellspacing="0" cellpadding="0" style="width:100%;max-width:560px;background:#fff;border:1px solid #e0e4e9;border-radius:16px;overflow:hidden"><tr><td style="padding:26px 32px;background:#142c52;font-size:28px;color:#dfb653;font-weight:bold">attentive.</td></tr><tr><td style="padding:32px"><h1 style="font-size:25px;line-height:1.3">{{.Title}}</h1><p style="white-space:pre-line;font-size:15px;line-height:1.8;color:#53657c">{{.Body}}</p><p style="display:inline-block;padding:12px 18px;background:#fff1cc;border-radius:8px;font-size:21px;font-weight:bold">{{.Code}}</p>{{if .WhatsAppLink}}<p style="margin:24px 0"><a href="{{.WhatsAppLink}}" style="display:inline-block;padding:14px 22px;border-radius:8px;background:#142c52;color:#fff;text-decoration:none;font-weight:bold">{{.Button}}</a></p>{{end}}<p style="font-size:13px;line-height:1.7;color:#66758a">{{.Footer}}</p></td></tr></table></td></tr></table></body></html>`
		values := map[string]string{"Title": message.Subject, "Body": run(c[string(k)+".body"], v), "Code": d.Code, "WhatsAppLink": d.WhatsAppLink, "Button": c["urgent.whatsappButton"], "Footer": c["signature"]}
		if k == MeetingReady {
			values["WhatsAppLink"] = d.Link
			values["Button"] = c["urgent.meetingButton"]
		}
		var body bytes.Buffer
		if err := htmltemplate.Must(htmltemplate.New("urgent").Parse(layout)).Execute(&body, values); err != nil {
			panic(err)
		}
		message.HTML = body.String()
	}

	return message
}
