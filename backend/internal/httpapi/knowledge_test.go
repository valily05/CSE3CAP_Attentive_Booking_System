package httpapi_test

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"strings"
	"testing"
	"time"

	"careconnect/internal/app"
	"careconnect/internal/domain/schedule"
	"careconnect/internal/domain/wib"
	"careconnect/internal/httpapi"
	"careconnect/internal/httpapi/apitest"
	"careconnect/internal/platform/knowledge"
	"careconnect/internal/store"
)

type knowledgeFake struct {
	calls    int
	fail     bool
	invalid  bool
	previous []string
	evidence []knowledge.Evidence
	after    func()
}

func (f *knowledgeFake) Generate(_ context.Context, _ string, previous []string, evidence []knowledge.Evidence) (knowledge.Result, error) {
	f.calls++
	f.previous = previous
	f.evidence = evidence
	if f.fail {
		return knowledge.Result{}, errors.New("secret diagnostic")
	}
	if f.after != nil {
		f.after()
	}
	id := evidence[0].ID
	if f.invalid {
		id = "invented"
	}
	return knowledge.Result{Found: true, Claims: []knowledge.Claim{{Text: "Fictional test procedure.", Source: id, Quote: evidence[0].Text}}}, nil
}
func TestKnowledgeCRUDRetrievalAndAnswers(t *testing.T) {
	e := apitest.New(t)
	fake := &knowledgeFake{}
	e.App = app.New(app.Deps{Store: e.Store, Clock: e.Clock, Mail: e.Mail, Knowledge: fake})
	e.Server.Config.Handler = httpapi.New(e.App)
	admin := e.StaffUser("admin", "knowledge-admin@example.test", "")
	const root = "/api/admin/knowledge"
	var doc store.KnowledgeDocument
	body := map[string]any{"title": "Fictional test manual", "content": "The fictional zephyr protocol requires a test administrator review before a rehearsal.", "approved": false, "revision": 0}
	if got := admin.Do("POST", root+"/documents", body, &doc); got != 200 || doc.ID == "" {
		t.Fatalf("create=%d %+v", got, doc)
	}
	var answer app.KnowledgeAnswer
	ask := func(question string, previous []string) int {
		return admin.Do("POST", root+"/ask", app.KnowledgeInput{Question: question, Previous: previous}, &answer)
	}
	if got := ask("zephyr protocol", nil); got != 200 || answer.Found || fake.calls != 0 {
		t.Fatal("draft leaked to retrieval")
	}
	body["approved"] = true
	body["revision"] = doc.Revision
	if admin.Do("PUT", root+"/documents/"+doc.ID, body, &doc) != 200 {
		t.Fatal("approval failed")
	}
	if got := ask("zephyr protocol", nil); got != 200 || !answer.Found || len(answer.Sources) != 1 || answer.Sources[0].Citation != "S1" {
		t.Fatalf("ask=%d %+v", got, answer)
	}
	if len(fake.evidence) != 1 || !strings.Contains(fake.evidence[0].Text, "zephyr") {
		t.Fatal("missing supplied evidence")
	}
	if got := ask("quuxnonexistent", nil); got != 200 || answer.Found {
		t.Fatal("unknown question fabricated")
	}
	if got := ask("what next", []string{"zephyr protocol"}); got != 200 || !answer.Found || len(fake.previous) != 1 {
		t.Fatal("follow-up lost its bounded context")
	}
	fake.fail = true
	if got := ask("zephyr", nil); got != 503 {
		t.Fatalf("provider error=%d", got)
	}
	fake.fail = false
	fake.invalid = true
	if got := ask("zephyr", nil); got != 503 {
		t.Fatalf("invalid source accepted: %d", got)
	}
	fake.invalid = false
	// Stale updates must not overwrite a newer approved source.
	if got := admin.Do("PUT", root+"/documents/"+doc.ID, body, nil); got != 409 {
		t.Fatalf("stale update=%d", got)
	}
	body["revision"] = doc.Revision
	body["content"] = "The fictional aurelia procedure is reviewed by test staff."
	if got := admin.Do("PUT", root+"/documents/"+doc.ID, body, &doc); got != 200 {
		t.Fatalf("update=%d", got)
	}
	if got := ask("zephyr", nil); got != 200 || answer.Found {
		t.Fatal("old chunks survived reindex")
	}
	if got := ask("aurelia", nil); got != 200 || !answer.Found {
		t.Fatal("new chunks not indexed")
	}
	if got := admin.Do("POST", root+"/documents/"+doc.ID+"/delete", map[string]int{"revision": doc.Revision}, nil); got != 204 {
		t.Fatalf("delete=%d", got)
	}
	if got := admin.Do("GET", root+"/documents/"+doc.ID, nil, nil); got != 404 {
		t.Fatalf("deleted document visible: %d", got)
	}
	if got := ask("aurelia", nil); got != 200 || answer.Found {
		t.Fatal("deleted source still retrieved")
	}
}
func TestKnowledgePermissionsValidationAndDisabled(t *testing.T) {
	e := apitest.New(t)
	anonymous := e.Client()
	psych := e.StaffUser("psychologist", "knowledge-psych@example.test", "")
	admin := e.StaffUser("admin", "knowledge-admin@example.test", "")
	const root = "/api/admin/knowledge"
	for _, route := range []struct{ method, path string }{{"GET", "/status"}, {"GET", "/conversations"}, {"POST", "/conversations"}, {"GET", "/conversations/missing"}, {"PUT", "/conversations/missing/pin"}, {"POST", "/conversations/missing/delete"}, {"GET", "/system"}, {"GET", "/clients?q=Test"}, {"GET", "/client-schedule"}, {"GET", "/documents"}, {"GET", "/documents/missing"}, {"POST", "/documents"}, {"PUT", "/documents/missing"}, {"POST", "/documents/missing/delete"}, {"POST", "/ask"}} {
		if got := anonymous.Do(route.method, root+route.path, nil, nil); got != http.StatusUnauthorized {
			t.Fatalf("anonymous %s=%d", route.path, got)
		}
		if got := psych.Do(route.method, root+route.path, nil, nil); got != http.StatusForbidden {
			t.Fatalf("non-admin %s=%d", route.path, got)
		}
	}
	if got := admin.Do("POST", root+"/ask", app.KnowledgeInput{Question: "policy"}, nil); got != 503 {
		t.Fatalf("disabled=%d", got)
	}
	for _, content := range []string{"", string([]byte{0}), strings.Repeat("x", 65537)} {
		if got := admin.Do("POST", root+"/documents", map[string]any{"title": "Test", "content": content}, nil); got != 400 {
			t.Fatalf("invalid content accepted %d", got)
		}
	}
	if got := admin.Do("POST", root+"/documents", map[string]any{"title": "Test", "content": "valid text", "url": "https://untrusted.invalid"}, nil); got != 400 {
		t.Fatalf("unknown fields accepted %d", got)
	}
}
func TestKnowledgeRejectsRevokedEvidenceDuringGeneration(t *testing.T) {
	e := apitest.New(t)
	fake := &knowledgeFake{}
	e.App = app.New(app.Deps{Store: e.Store, Clock: e.Clock, Mail: e.Mail, Knowledge: fake})
	e.Server.Config.Handler = httpapi.New(e.App)
	admin := e.StaffUser("admin", "knowledge-race@example.test", "")
	var doc store.KnowledgeDocument
	if got := admin.Do("POST", "/api/admin/knowledge/documents", map[string]any{"title": "Fictional", "content": "Rehearsal zephyr instructions for test staff only.", "approved": true}, &doc); got != 200 {
		t.Fatal(got)
	}
	fake.after = func() {
		if got := admin.Do("POST", "/api/admin/knowledge/documents/"+doc.ID+"/delete", map[string]int{"revision": doc.Revision}, nil); got != 204 {
			t.Fatal(got)
		}
	}
	if got := admin.Do("POST", "/api/admin/knowledge/ask", app.KnowledgeInput{Question: "zephyr"}, nil); got != 409 {
		t.Fatalf("revoked evidence returned: %d", got)
	}
}

func TestKnowledgeBuiltinsAndPrivateLookup(t *testing.T) {
	e := apitest.New(t)
	ctx := context.Background()
	fake := &knowledgeFake{}
	e.App = app.New(app.Deps{Store: e.Store, Clock: e.Clock, Mail: e.Mail, Knowledge: fake})
	e.Server.Config.Handler = httpapi.New(e.App)
	admin := e.StaffUser("admin", "lookup-admin@example.test", "")
	const root = "/api/admin/knowledge"
	var system struct{ Sources []store.KnowledgeSource }
	if admin.Do("GET", root+"/system", nil, &system) != 200 || len(system.Sources) < 5 {
		t.Fatal("built-in guidance missing")
	}
	var answer app.KnowledgeAnswer
	if admin.Do("POST", root+"/ask", app.KnowledgeInput{Question: "How do we reschedule a booking?"}, &answer) != 200 || !answer.Found || fake.calls != 1 || answer.Sources[0].Origin != "system" {
		t.Fatal("system question required uploaded documents")
	}
	for _, q := range []string{"Does Rina have any schedule today?", "Apakah klien ada jadwal hari ini?", "Find client@example.test", "Check +6281234567890"} {
		if admin.Do("POST", root+"/ask", app.KnowledgeInput{Question: q}, &answer) != 200 || !strings.HasPrefix(answer.Kind, "client_") || fake.calls != 1 {
			t.Fatal("operational question reached provider")
		}
	}
	if admin.Do("POST", root+"/ask", app.KnowledgeInput{Question: "How do we reschedule a booking?", Previous: []string{"Does Rina have any session today?"}}, &answer) != 200 || len(fake.previous) != 0 {
		t.Fatal("private lookup history leaked")
	}
	settings, err := e.Store.Settings(ctx)
	if err != nil {
		t.Fatal(err)
	}
	settings.MinLead = 48 * time.Hour
	if err := e.Store.UpdateSettings(ctx, settings, ""); err != nil {
		t.Fatal(err)
	}
	if admin.Do("GET", root+"/system", nil, &system) != 200 || !strings.Contains(system.Sources[1].Content, "48 hours") {
		t.Fatal("rules ignored live settings")
	}
	e.SeedCatalog()
	psych := e.SeedPsychologist(store.NewPsychologist{Name: "Fictional Psychologist", SessionTypes: []string{"video"}, ServiceIDs: []string{"adult-60"}})
	first, err := e.Store.CreateClient(ctx, store.NewClient{Name: "Fictional Rina", Email: "rina-one@example.test", Phone: "081234567890"})
	if err != nil {
		t.Fatal(err)
	}
	second, err := e.Store.CreateClient(ctx, store.NewClient{Name: "Fictional Rina", Email: "rina-two@example.test", Phone: "081234567891"})
	if err != nil {
		t.Fatal(err)
	}
	var matches struct{ Clients []app.KnowledgeClient }
	if admin.Do("GET", root+"/clients?q=Fictional", nil, &matches) != 200 || len(matches.Clients) != 2 {
		t.Fatal("duplicate name disambiguation missing")
	}
	day := wib.StartOfDay(e.Clock.Now())
	create := func(client string, at time.Time) store.Created {
		b, err := e.Store.CreateBooking(ctx, store.NewBooking{ClientID: client, PsychologistID: psych, ServiceID: "adult-60", Mode: schedule.Online, OnlineChannel: "video", Start: at, End: at.Add(time.Hour)})
		if err != nil {
			t.Fatal(err)
		}
		return b
	}
	create(first, day)
	cancelled := create(first, day.Add(23*time.Hour))
	create(first, day.AddDate(0, 0, 1))
	create(second, day.Add(10*time.Hour))
	if err := e.Store.CancelBooking(ctx, store.Cancellation{BookingID: cancelled.ID, Reason: "other", At: day}); err != nil {
		t.Fatal(err)
	}
	// Calendar day must follow WIB, even when UTC is still the previous day.
	e.Clock.Set(day.Add(30 * time.Minute))
	var result app.KnowledgeSchedule
	if got := admin.Do("GET", root+"/client-schedule?clientId="+first+"&date=today", nil, &result); got != 200 || len(result.Bookings) != 2 || result.Confirmed != 1 || result.Date != day.Format(time.DateOnly) {
		t.Fatalf("wrong day/client/status filtering: %d %+v", got, result)
	}
	if admin.Do("GET", root+"/client-schedule?clientId="+first+"&date=tomorrow", nil, &result) != 200 || len(result.Bookings) != 1 {
		t.Fatal("tomorrow boundary incorrect")
	}
	if admin.Do("GET", root+"/client-schedule?clientId="+first+"&date=2026-03-04", nil, &result) != 200 || len(result.Bookings) != 0 {
		t.Fatal("empty day fabricated a booking")
	}
	for _, path := range []string{"/client-schedule?clientId=not-a-uuid", "/client-schedule?clientId=" + first + "&date=bad", "/clients?q=" + strings.Repeat("a", 101)} {
		if admin.Do("GET", root+path, nil, nil) != 400 {
			t.Fatal("invalid lookup accepted")
		}
	}
	if fake.calls != 2 {
		t.Fatal("client record lookup called Gemini")
	}
	// Live lookup continues to require admin, even when generation is disabled.
	e.App = app.New(app.Deps{Store: e.Store, Clock: e.Clock, Mail: e.Mail})
	e.Server.Config.Handler = httpapi.New(e.App)
	if admin.Do("GET", root+"/client-schedule?clientId="+first, nil, &result) != 200 {
		t.Fatal("local lookup depended on AI")
	}
	client := e.SignUpClient("Fictional User", "lookup-client@example.test", false)
	if client.Do("GET", root+"/clients?q=Rina", nil, nil) != 403 || client.Do("GET", root+"/client-schedule?clientId="+first, nil, nil) != 403 {
		t.Fatal("client obtained another client's records")
	}
}

func TestKnowledgeConversationOwnershipAndPersistence(t *testing.T) {
	e := apitest.New(t)
	fake := &knowledgeFake{}
	e.App = app.New(app.Deps{Store: e.Store, Clock: e.Clock, Mail: e.Mail, Knowledge: fake})
	e.Server.Config.Handler = httpapi.New(e.App)
	first := e.StaffUser("admin", "chat-owner@example.test", "")
	second := e.StaffUser("admin", "chat-other@example.test", "")
	const root = "/api/admin/knowledge/conversations"
	var conversation store.KnowledgeConversation
	if first.Do("POST", root, map[string]any{}, &conversation) != 201 || conversation.ID == "" {
		t.Fatal("create failed")
	}
	if second.Do("GET", root+"/"+conversation.ID, nil, nil) != 404 || second.Do("PUT", root+"/"+conversation.ID+"/pin", map[string]bool{"pinned": true}, nil) != 404 || second.Do("POST", root+"/"+conversation.ID+"/delete", nil, nil) != 404 {
		t.Fatal("another administrator accessed saved chat")
	}
	if second.Do("POST", "/api/admin/knowledge/ask", app.KnowledgeInput{Question: "How do we reschedule a booking?", ConversationID: conversation.ID}, nil) != 404 || fake.calls != 0 {
		t.Fatal("owner checked after generation")
	}
	var answer app.KnowledgeAnswer
	if first.Do("POST", "/api/admin/knowledge/ask", app.KnowledgeInput{Question: "How do we reschedule a booking?", ConversationID: conversation.ID}, &answer) != 200 || !answer.Found {
		t.Fatal("answer failed")
	}
	if first.Do("POST", "/api/auth/logout", nil, nil) != 204 {
		t.Fatal("logout failed")
	}
	first.Login("chat-owner@example.test", "staff password")
	if first.Do("GET", root+"/"+conversation.ID, nil, &conversation) != 200 {
		t.Fatal("history not available")
	}
	var turns []app.KnowledgeSavedTurn
	if json.Unmarshal(conversation.Messages, &turns) != nil || len(turns) != 1 || !turns[0].Answer.Found || turns[0].Question != "How do we reschedule a booking?" {
		t.Fatal("generated answer not persisted")
	}
	if first.Do("PUT", root+"/"+conversation.ID+"/pin", map[string]bool{"pinned": true}, nil) != 204 {
		t.Fatal("pin failed")
	}
	var list struct{ Conversations []store.KnowledgeConversation }
	if first.Do("GET", root, nil, &list) != 200 || len(list.Conversations) != 1 || !list.Conversations[0].Pinned || len(list.Conversations[0].Messages) != 0 {
		t.Fatal("metadata/pin missing or full messages leaked into list")
	}
	if second.Do("GET", root, nil, &list) != 200 || len(list.Conversations) != 0 {
		t.Fatal("list leaked another admin's chats")
	}
	// The server never accepts a client-supplied history snapshot.
	if first.Do("POST", root, map[string]any{"messages": []string{"forged"}}, nil) != 400 {
		t.Fatal("untrusted snapshot accepted")
	}
	if first.Do("POST", root+"/"+conversation.ID+"/delete", nil, nil) != 204 || first.Do("GET", root+"/"+conversation.ID, nil, nil) != 404 {
		t.Fatal("delete failed")
	}
}

func TestKnowledgeChatResolvesClientLocally(t *testing.T) {
	e := apitest.New(t)
	fake := &knowledgeFake{}
	e.App = app.New(app.Deps{Store: e.Store, Clock: e.Clock, Mail: e.Mail, Knowledge: fake})
	e.Server.Config.Handler = httpapi.New(e.App)
	admin := e.StaffUser("admin", "chat-schedule@example.test", "")
	ctx := context.Background()
	id, err := e.Store.CreateClient(ctx, store.NewClient{Name: "Rina Test", Email: "rina@example.test", Phone: "081234567890"})
	if err != nil {
		t.Fatal(err)
	}
	var answer app.KnowledgeAnswer
	ask := func(in app.KnowledgeInput) int { return admin.Do("POST", "/api/admin/knowledge/ask", in, &answer) }
	if ask(app.KnowledgeInput{Question: "Does Rina Test have any schedule today?"}) != 200 || answer.Kind != "client_schedule" || answer.Lookup.Schedule.Client.ID != id {
		t.Fatal("named client not resolved in chat")
	}
	if ask(app.KnowledgeInput{Question: "Does this client have a session today?"}) != 200 || answer.Kind != "client_selection" || answer.Lookup.Query != "" {
		t.Fatal("missing identity guessed")
	}
	if ask(app.KnowledgeInput{Question: "Does Rina Test have a session next week?"}) != 200 || !answer.Lookup.NeedsDate {
		t.Fatal("unsupported date silently guessed")
	}
	if ask(app.KnowledgeInput{Question: "Apakah Rina Test ada sesi besok?"}) != 200 || answer.Lookup.Date != "2026-03-03" {
		t.Fatal("Indonesian date/name failed")
	}
	if _, err = e.Store.CreateClient(ctx, store.NewClient{Name: "Rina Test", Email: "rina-two@example.test", Phone: "081234567891"}); err != nil {
		t.Fatal(err)
	}
	if ask(app.KnowledgeInput{Question: "Does Rina Test have any schedule today?"}) != 200 || answer.Kind != "client_selection" || len(answer.Lookup.Clients) != 2 {
		t.Fatal("ambiguous name auto-selected")
	}
	if ask(app.KnowledgeInput{Question: "Check that client", ClientID: id, LookupDate: "2026-03-02"}) != 200 || answer.Lookup.Schedule.Client.ID != id {
		t.Fatal("explicit identity not honored")
	}
	var c store.KnowledgeConversation
	if admin.Do("POST", "/api/admin/knowledge/conversations", map[string]any{}, &c) != 201 {
		t.Fatal("create")
	}
	if ask(app.KnowledgeInput{Question: "Does Rina Test have any schedule today?", ClientID: id, LookupDate: "today", ConversationID: c.ID}) != 200 {
		t.Fatal("saved lookup")
	}
	if admin.Do("GET", "/api/admin/knowledge/conversations/"+c.ID, nil, &c) != 200 {
		t.Fatal("history")
	}
	var turns []app.KnowledgeSavedTurn
	if json.Unmarshal(c.Messages, &turns) != nil || len(turns) != 1 || turns[0].Answer.Lookup != nil || turns[0].Answer.Kind != "client_lookup" {
		t.Fatal("live record data persisted")
	}
	if fake.calls != 0 {
		t.Fatal("client question reached Gemini")
	}
}

// Evaluation suite: real database, deterministic local clock, no live provider calls.
func TestKnowledgeOperationsAndFeedback(t *testing.T) {
	e := apitest.New(t)
	e.SeedCatalog()
	fake := &knowledgeFake{}
	e.App = app.New(app.Deps{Store: e.Store, Clock: e.Clock, Mail: e.Mail, Knowledge: fake})
	e.Server.Config.Handler = httpapi.New(e.App)
	admin := e.StaffUser("admin", "operations@example.test", "")
	other := e.StaffUser("admin", "other-operations@example.test", "")
	const root = "/api/admin/knowledge"
	psych := e.SeedPsychologist(store.NewPsychologist{Name: "Test Psychologist", SessionTypes: []string{"in_person"}, ServiceIDs: []string{"adult-60"}, LocationIDs: []string{"bsd", "jakarta"}})
	ctx := context.Background()
	day := wib.StartOfDay(e.Clock.Now())
	for i := 0; i < 22; i++ {
		id, err := e.Store.CreateClient(ctx, store.NewClient{Name: fmt.Sprintf("Demo Client %02d", i), Email: fmt.Sprintf("demo%d@example.test", i), Phone: "081234567890"})
		if err != nil {
			t.Fatal(err)
		}
		_, err = e.Store.CreateBooking(ctx, store.NewBooking{ClientID: id, PsychologistID: psych, ServiceID: "adult-60", Mode: schedule.InPerson, LocationID: "bsd", Start: day.Add(time.Duration(i) * 2 * time.Hour), End: day.Add(time.Duration(i)*2*time.Hour + time.Hour)})
		if err != nil {
			t.Fatal(err)
		}
	}
	ask := func(in app.KnowledgeInput) app.KnowledgeAnswer {
		t.Helper()
		var out app.KnowledgeAnswer
		if got := admin.Do("POST", root+"/ask", in, &out); got != 200 {
			t.Fatalf("ask %q: %d", in.Question, got)
		}
		return out
	}
	clarify := ask(app.KnowledgeInput{Question: "Can I see the full client list for BSD?"})
	if clarify.Operation == nil || clarify.Operation.Needs != "" || clarify.Operation.Branch != "all" {
		t.Fatal("clients should be shared")
	}
	first := ask(app.KnowledgeInput{Question: "Clients with bookings at BSD", Operation: "branch_clients", Branch: "bsd"})
	if len(first.Operation.Records) != 20 || !first.Operation.More {
		t.Fatal("pagination first page")
	}
	second := ask(app.KnowledgeInput{Question: "More results", Operation: "branch_clients", Branch: "bsd", Offset: 20})
	if len(second.Operation.Records) != 2 || second.Operation.More || second.Operation.Records[0].ID == first.Operation.Records[0].ID {
		t.Fatal("pagination second page")
	}
	none := ask(app.KnowledgeInput{Question: "Clients with bookings at Jakarta", Operation: "branch_clients", Branch: "jakarta"})
	if len(none.Operation.Records) != 20 || none.Operation.Branch != "all" {
		t.Fatal("clients incorrectly scoped to branch")
	}
	today := ask(app.KnowledgeInput{Question: "Show today's BSD sessions"})
	if today.Operation.Operation != "branch_schedule" || len(today.Operation.Records) != 12 || today.Operation.Date != "2026-03-02" {
		t.Fatalf("WIB day %+v", today.Operation)
	}
	missing := ask(app.KnowledgeInput{Question: "Show all clients"})
	if missing.Operation.Needs != "" || missing.Operation.Branch != "all" {
		t.Fatal("clients incorrectly require a branch")
	}
	date := ask(app.KnowledgeInput{Question: "Show BSD sessions next week"})
	if date.Operation.Needs != "date" {
		t.Fatal("range guessed")
	}
	ready := ask(app.KnowledgeInput{Question: "Which priority requests need attention?"})
	if ready.Operation.Operation != "priority_queue" {
		t.Fatal("priority route")
	}
	if fake.calls != 0 {
		t.Fatal("live records reached synthesis")
	}
	var chat store.KnowledgeConversation
	if admin.Do("POST", root+"/conversations", map[string]any{}, &chat) != 201 {
		t.Fatal("create")
	}
	answer := ask(app.KnowledgeInput{Question: "Show BSD sessions today", ConversationID: chat.ID})
	if answer.FeedbackIndex == nil || *answer.FeedbackIndex != 0 {
		t.Fatal("feedback index missing")
	}
	path := root + "/conversations/" + chat.ID + "/feedback"
	body := map[string]any{"index": 0, "helpful": false, "reason": "missing_information"}
	if other.Do("PUT", path, body, nil) != 404 {
		t.Fatal("cross-owner feedback allowed")
	}
	if admin.Do("PUT", path, body, nil) != 204 {
		t.Fatal("feedback save")
	}
	body["helpful"] = true
	body["reason"] = ""
	if admin.Do("PUT", path, body, nil) != 204 {
		t.Fatal("feedback update")
	}
	body["index"] = 1
	if admin.Do("PUT", path, body, nil) != 404 {
		t.Fatal("nonexistent answer accepted")
	}
	if admin.Do("GET", root+"/conversations/"+chat.ID, nil, &chat) != 200 {
		t.Fatal("history")
	}
	var turns []app.KnowledgeSavedTurn
	if json.Unmarshal(chat.Messages, &turns) != nil || turns[0].Answer.Operation != nil {
		t.Fatal("records persisted")
	}
	if e.Client().Do("PUT", path, body, nil) != 401 {
		t.Fatal("anonymous feedback")
	}
}

func TestKnowledgeNaturalQuestionsEvaluation(t *testing.T) {
	e := apitest.New(t)
	admin := e.StaffUser("admin", "natural@example.test", "")
	id, err := e.Store.CreateClient(context.Background(), store.NewClient{Name: "Rina Test", Email: "natural@example.test", Phone: "081234567890"})
	if err != nil {
		t.Fatal(err)
	}
	for _, q := range []string{"Is Rina Test coming in today?", "Will Rina Test be attending tomorrow?", "Is Rina Test booked today?", "Apakah Rina Test datang hari ini?", "Does Rina Test have a session today?"} {
		var out app.KnowledgeAnswer
		if admin.Do("POST", "/api/admin/knowledge/ask", app.KnowledgeInput{Question: q}, &out) != 200 || out.Lookup == nil || out.Lookup.Schedule == nil || out.Lookup.Schedule.Client.ID != id {
			t.Errorf("evaluation failed: %s", q)
		}
	}
}

func TestKnowledgePsychologistSchedulesAndOnlineBranches(t *testing.T) {
	e := apitest.New(t)
	e.SeedCatalog()
	admin := e.StaffUser("admin", "psych-lookup@example.test", "")
	ctx := context.Background()
	day := wib.StartOfDay(e.Clock.Now())
	psych := e.SeedPsychologist(store.NewPsychologist{Name: "Hendra Kusuma", SessionTypes: []string{"video"}, ServiceIDs: []string{"adult-60"}, LocationIDs: []string{"bsd"}})
	other := e.SeedPsychologist(store.NewPsychologist{Name: "Other Psychologist", SessionTypes: []string{"video"}, ServiceIDs: []string{"adult-60"}, LocationIDs: []string{"malang"}})
	client, err := e.Store.CreateClient(ctx, store.NewClient{Name: "Hendra Kusuma", Email: "client-hendra@example.test", Phone: "081234567890"})
	if err != nil {
		t.Fatal(err)
	}
	for _, id := range []string{psych, other} {
		if _, err := e.Store.CreateBooking(ctx, store.NewBooking{ClientID: client, PsychologistID: id, ServiceID: "adult-60", Mode: schedule.Online, OnlineChannel: "video", Start: day.Add(10 * time.Hour), End: day.Add(11 * time.Hour)}); err != nil {
			t.Fatal(err)
		}
	}
	var answer app.KnowledgeAnswer
	if got := admin.Do("POST", "/api/admin/knowledge/ask", app.KnowledgeInput{Question: "Does Hendra Kusuma have any clients today?"}, &answer); got != 200 || answer.Kind != "psychologist_schedule" || answer.Lookup.Schedule.Psychologist.ID != psych || len(answer.Lookup.Schedule.Bookings) != 1 {
		t.Fatalf("psychologist lookup: %d %+v", got, answer)
	}
	b := answer.Lookup.Schedule.Bookings[0]
	if b.LocationID != "" || b.BranchID != "bsd" || b.BranchName == "" {
		t.Fatal("online branch confused with physical location")
	}
	var list struct{ Bookings []store.BookingView }
	if admin.Do("GET", "/api/admin/bookings?from=2026-03-02&to=2026-03-02&location=bsd", nil, &list) != 200 || len(list.Bookings) != 1 || list.Bookings[0].PsychologistID != psych {
		t.Fatal("BSD filter missed online session or leaked other branch")
	}
	if admin.Do("GET", "/api/admin/bookings?from=2026-03-02&to=2026-03-02&location=jakarta", nil, &list) != 200 || len(list.Bookings) != 0 {
		t.Fatal("cross branch booking")
	}
	var ambiguous app.KnowledgeAnswer
	if admin.Do("POST", "/api/admin/knowledge/ask", app.KnowledgeInput{Question: "Does Hendra Kusuma have a schedule today?"}, &ambiguous) != 200 || ambiguous.Lookup.Schedule != nil || len(ambiguous.Lookup.Clients) != 2 {
		t.Fatal("same-name client/psychologist not disambiguated")
	}
	var direct app.KnowledgeAnswer
	if admin.Do("POST", "/api/admin/knowledge/ask", app.KnowledgeInput{Question: "What about tomorrow?", PsychologistID: psych}, &direct) != 200 || direct.Lookup.Schedule.Psychologist.ID != psych || direct.Lookup.Date != "2026-03-03" {
		t.Fatal("psychologist follow-up")
	}
	// Clients without bookings must still be in the global directory response.
	if _, err := e.Store.CreateClient(ctx, store.NewClient{Name: "Never Booked", Email: "never@example.test", Phone: "081234567890"}); err != nil {
		t.Fatal(err)
	}
	var clients app.KnowledgeAnswer
	if admin.Do("POST", "/api/admin/knowledge/ask", app.KnowledgeInput{Question: "Show all clients"}, &clients) != 200 || len(clients.Operation.Records) != 2 || clients.Operation.Needs != "" {
		t.Fatal("clients were treated as branch-owned")
	}
	report, err := e.App.ReportAtBranch(ctx, app.Actor{Role: "admin"}, "week", day, "bsd")
	if err != nil || report.Totals.Sessions != 1 {
		t.Fatal("branch report excludes online booking", err)
	}
}

func TestKnowledgeWorkspaceReadCoverage(t *testing.T) {
	e := apitest.New(t)
	e.SeedCatalog()
	fake := &knowledgeFake{}
	e.App = app.New(app.Deps{Store: e.Store, Clock: e.Clock, Mail: e.Mail, Knowledge: fake})
	e.Server.Config.Handler = httpapi.New(e.App)
	admin := e.StaffUser("admin", "workspace@example.test", "")
	psych := e.SeedPsychologist(store.NewPsychologist{Name: "Demo Hendra", SessionTypes: []string{"video"}, LocationIDs: []string{"bsd"}, ServiceIDs: []string{"adult-60"}})
	_, err := e.Store.CreateClient(context.Background(), store.NewClient{Name: "Test Rina", Email: "test-rina@example.test", Phone: "081234567890"})
	if err != nil {
		t.Fatal(err)
	}
	questions := []struct{ q, operation string }{{"Show dashboard overview", "overview"}, {"Show today's schedule", "branch_schedule"}, {"Show tomorrow's appointments", "branch_schedule"}, {"How many psychologists are in BSD?", "psychologists"}, {"Show the waiting list", "waiting_list"}, {"Show reports this month", "reports"}, {"Show payments", "payments"}, {"Show recent activity", "activity"}, {"What are the current settings?", "settings"}, {"Show services", "services"}, {"Find Test Rina", "search"}, {"Search dashboard for Test Rina", "search"}, {"What dashboard data can you read?", "help"}}
	for _, c := range questions {
		var out app.KnowledgeAnswer
		got := admin.Do("POST", "/api/admin/knowledge/ask", app.KnowledgeInput{Question: c.q, ContextBranch: "bsd"}, &out)
		if got != 200 || out.Operation == nil || out.Operation.Operation != c.operation || !strings.HasPrefix(out.Operation.Href, "/admin") {
			t.Errorf("%s: %d %+v", c.q, got, out)
		}
	}
	var hours app.KnowledgeAnswer
	if admin.Do("POST", "/api/admin/knowledge/ask", app.KnowledgeInput{Question: "Show working hours", Operation: "hours", PsychologistID: psych}, &hours) != 200 || !strings.Contains(hours.Operation.Href, psych) {
		t.Fatal("hours identity")
	}
	var missing app.KnowledgeAnswer
	if admin.Do("POST", "/api/admin/knowledge/ask", app.KnowledgeInput{Question: "Show working hours"}, &missing) != 200 || missing.Operation.Needs != "psychologist" {
		t.Fatal("ambiguous hours identity guessed")
	}
	var reports app.KnowledgeAnswer
	if admin.Do("POST", "/api/admin/knowledge/ask", app.KnowledgeInput{Question: "Show reports for 2026-02"}, &reports) != 200 || !strings.HasPrefix(reports.Operation.Range, "2026-02-01") {
		t.Fatal("explicit report month ignored")
	}
	if admin.Do("POST", "/api/admin/knowledge/ask", app.KnowledgeInput{Question: "Show settings", Operation: "delete_all"}, nil) != 400 {
		t.Fatal("unknown operation accepted")
	}
	if e.Client().Do("POST", "/api/admin/knowledge/ask", app.KnowledgeInput{Question: "Show settings"}, nil) != 401 {
		t.Fatal("anonymous workspace read")
	}
	var filtered app.KnowledgeAnswer
	if admin.Do("POST", "/api/admin/knowledge/ask", app.KnowledgeInput{Question: "Show cancelled priority requests"}, &filtered) != 200 || filtered.Operation.Status != "cancelled" {
		t.Fatal("priority status filter")
	}
	var namedHours app.KnowledgeAnswer
	if admin.Do("POST", "/api/admin/knowledge/ask", app.KnowledgeInput{Question: "Show Demo Hendra's hours"}, &namedHours) != 200 || namedHours.Operation.Needs != "" || !strings.Contains(namedHours.Operation.Href, psych) {
		t.Fatal("named working hours")
	}
	if fake.calls != 0 {
		t.Fatal("live workspace data reached Gemini")
	}
	var chat store.KnowledgeConversation
	if admin.Do("POST", "/api/admin/knowledge/conversations", map[string]any{}, &chat) != 201 {
		t.Fatal("create")
	}
	var answer app.KnowledgeAnswer
	if admin.Do("POST", "/api/admin/knowledge/ask", app.KnowledgeInput{Question: "Find Test Rina", ConversationID: chat.ID}, &answer) != 200 || len(answer.Operation.Records) == 0 {
		t.Fatal("search failed")
	}
	if admin.Do("GET", "/api/admin/knowledge/conversations/"+chat.ID, nil, &chat) != 200 {
		t.Fatal("saved chat")
	}
	var turns []app.KnowledgeSavedTurn
	if json.Unmarshal(chat.Messages, &turns) != nil || turns[0].Answer.Operation != nil {
		t.Fatal("operational data persisted in chat answer")
	}
}
