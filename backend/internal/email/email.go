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
	if k != AdminInvitation && k != StaffBookingChanged {
		message.HTML = renderClientHTML(locale, k, d, message.Subject, bodyText, c)
	}

	return message
}
