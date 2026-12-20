package email

import (
	"bytes"
	"html/template"
	"regexp"
	"strings"
)

type clientAction struct {
	URL, Label string
	Plain      bool
}
type clientPart struct{ Text, URL string }

var clientURL = regexp.MustCompile(`https?://[^\s<>]+`)
var clientLayout = template.Must(template.New("client-email").Parse(`<!doctype html><html lang="{{.Locale}}"><body style="margin:0;background:#f8f4ee;font-family:Arial,sans-serif;color:#14284b"><table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr><td align="center" style="padding:32px 16px"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;background:#fff;border:1px solid #e5dccd;border-radius:18px;overflow:hidden"><tr><td style="padding:25px 28px;background:#14284b;color:#dfb653;font-size:29px;font-weight:bold">attentive.</td></tr><tr><td style="padding:28px"><h1 style="font-size:24px;line-height:1.35;letter-spacing:-.4px;margin:0 0 22px;color:#14284b">{{.Title}}</h1>{{if .Code}}<p style="display:inline-block;margin:0 0 20px;padding:9px 14px;background:#fff1cc;border-radius:7px;color:#14284b;font-size:18px;font-weight:bold">{{.Code}}</p>{{end}}{{range .Paragraphs}}<p style="white-space:pre-line;font-size:15px;line-height:1.8;color:#526078;margin:0 0 16px;overflow-wrap:anywhere">{{range .}}{{if .URL}}<a href="{{.URL}}" target="_self" style="color:#966a1d;text-decoration:underline;overflow-wrap:anywhere">{{.Text}}</a>{{else}}{{.Text}}{{end}}{{end}}</p>{{end}}{{range .Actions}}<table role="presentation" cellspacing="0" cellpadding="0" style="margin:14px 0"><tr><td>{{if .Plain}}<a href="{{.URL}}" target="_self" style="font-size:15px;line-height:1.7;color:#966a1d;overflow-wrap:anywhere">{{.Label}}</a>{{else}}<a href="{{.URL}}" target="_self" style="display:inline-block;padding:13px 21px;background:#d6a74d;border:1px solid #d6a74d;border-radius:8px;color:#14284b;font-size:14px;line-height:1.5;font-weight:bold;text-decoration:none">{{.Label}}</a>{{end}}</td></tr></table>{{end}}<hr style="border:0;border-top:1px solid #ebe4d9;margin:26px 0 18px"><p style="white-space:pre-line;font-size:13px;line-height:1.7;color:#647084;margin:0">{{.Signoff}}</p></td></tr></table></td></tr></table></body></html>`))

func renderClientHTML(locale string, k Kind, d Data, title, body string, c map[string]string) string {
	if locale != "en" && locale != "id" {
		locale = fallback
	}
	var actions []clientAction
	add := func(url, label string, plain bool) {
		if url != "" {
			actions = append(actions, clientAction{URL: url, Label: label, Plain: plain})
		}
	}
	switch k {
	case VerifyEmail:
		add(d.Link, c["verification.button"], false)
	case ResetPassword:
		add(d.Link, d.Link, true)
	case ClientAccess:
		add(d.Link, c["client_access.button"], false)
	case Reminder:
		attend, change := "I will attend", "I need to reschedule"
		if locale == "id" {
			attend, change = "Saya akan hadir", "Ubah jadwal"
		}
		add(d.AttendLink, attend, false)
		add(d.Link, change, true)
		lines := strings.Split(body, "\n")
		if len(lines) >= 2 {
			body = strings.Join(lines[:len(lines)-2], "\n")
		}
	case FollowUp:
		add(d.Link, c["follow_up.button_yes"], false)
		add(d.UnsubscribeLink, c["follow_up.button_no"], true)
	case UrgentReceived:
		add(d.WhatsAppLink, c["urgent.whatsappButton"], false)
		if strings.Contains(body, d.Link) {
			add(d.Link, c["email.open"], true)
		}
	case MeetingReady:
		add(d.Link, c["urgent.meetingButton"], false)
	default:
		if strings.Contains(body, d.Link) {
			add(d.Link, c["email.open"], true)
		}
	}
	for _, action := range actions {
		body = strings.ReplaceAll(body, action.URL, "")
	}
	var paragraphs [][]clientPart
	for _, paragraph := range strings.Split(body, "\n\n") {
		paragraph = strings.TrimSpace(paragraph)
		if paragraph == "" {
			continue
		}
		var parts []clientPart
		offset := 0
		for _, match := range clientURL.FindAllStringIndex(paragraph, -1) {
			parts = append(parts, clientPart{Text: paragraph[offset:match[0]]}, clientPart{Text: paragraph[match[0]:match[1]], URL: paragraph[match[0]:match[1]]})
			offset = match[1]
		}
		parts = append(parts, clientPart{Text: paragraph[offset:]})
		paragraphs = append(paragraphs, parts)
	}
	var out bytes.Buffer
	values := struct {
		Locale, Title, Code, Signoff string
		Paragraphs                   [][]clientPart
		Actions                      []clientAction
	}{locale, title, d.Code, c["signature"], paragraphs, actions}
	if err := clientLayout.Execute(&out, values); err != nil {
		panic(err)
	}
	return out.String()
}
