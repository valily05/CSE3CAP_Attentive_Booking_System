package app

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"sync"
	"time"
	"unicode"
	"unicode/utf8"

	"careconnect/internal/platform/knowledge"
	"careconnect/internal/store"
)

// Knowledge failures map to stable API codes without provider details.
var (
	ErrKnowledgeDisabled = errors.New("knowledge AI disabled")
	ErrKnowledgeBusy     = errors.New("knowledge AI busy")
)

// KnowledgeInput contains the current question and bounded prior user questions, never model history.
type KnowledgeInput struct {
	Status         string   `json:"status,omitempty"`
	Period         string   `json:"period,omitempty"`
	ContextBranch  string   `json:"contextBranch,omitempty"`
	Operation      string   `json:"operation,omitempty"`
	Branch         string   `json:"branch,omitempty"`
	Offset         int      `json:"offset,omitempty"`
	PsychologistID string   `json:"psychologistId,omitempty"`
	ClientID       string   `json:"clientId,omitempty"`
	LookupQuery    string   `json:"lookupQuery,omitempty"`
	LookupLatest   bool     `json:"lookupLatest,omitempty"`
	LookupDate     string   `json:"lookupDate,omitempty"`
	ConversationID string   `json:"conversationId,omitempty"`
	Question       string   `json:"question"`
	Previous       []string `json:"previous"`
}

// KnowledgeAnswer includes validated claims and only the cited evidence.
type KnowledgeAnswer struct {
	Operation     *KnowledgeOperation     `json:"operation,omitempty"`
	FeedbackIndex *int                    `json:"feedbackIndex,omitempty"`
	Lookup        *KnowledgeChatLookup    `json:"lookup,omitempty"`
	Kind          string                  `json:"kind,omitempty"`
	Found         bool                    `json:"found"`
	Claims        []knowledge.Claim       `json:"claims"`
	Sources       []store.KnowledgeSource `json:"sources"`
}

type knowledgeWindow struct {
	at    time.Time
	count int
}
type knowledgeLimits struct {
	mu     sync.Mutex
	users  map[string]knowledgeWindow
	active int
}

func (a *App) beginKnowledge(user string) bool {
	a.knowledgeLimits.mu.Lock()
	defer a.knowledgeLimits.mu.Unlock()
	now := a.clock.Now()
	if a.knowledgeLimits.users == nil {
		a.knowledgeLimits.users = map[string]knowledgeWindow{}
	}
	for id, w := range a.knowledgeLimits.users {
		if now.Sub(w.at) >= time.Minute {
			delete(a.knowledgeLimits.users, id)
		}
	}
	w := a.knowledgeLimits.users[user]
	if w.count >= 10 || a.knowledgeLimits.active >= 4 {
		return false
	}
	if w.count == 0 {
		w.at = now
	}
	w.count++
	a.knowledgeLimits.users[user] = w
	a.knowledgeLimits.active++
	return true
}
func (a *App) endKnowledge() {
	a.knowledgeLimits.mu.Lock()
	a.knowledgeLimits.active--
	a.knowledgeLimits.mu.Unlock()
}

// KnowledgeStatus reports configuration, never provider credentials.
func (a *App) KnowledgeStatus(actor Actor) (bool, error) {
	if !actor.IsAdmin() {
		return false, ErrForbidden
	}
	return a.knowledge != nil, nil
}

// KnowledgeDocuments lists references for authorized administrators.
func (a *App) KnowledgeDocuments(ctx context.Context, actor Actor) ([]store.KnowledgeDocument, error) {
	if !actor.IsAdmin() {
		return nil, ErrForbidden
	}
	return a.store.KnowledgeDocuments(ctx)
}

// KnowledgeDocument returns a source for editing or inspection.
func (a *App) KnowledgeDocument(ctx context.Context, actor Actor, id string) (store.KnowledgeDocument, error) {
	if !actor.IsAdmin() {
		return store.KnowledgeDocument{}, ErrForbidden
	}
	return a.store.KnowledgeDocument(ctx, id)
}

// SaveKnowledge validates plain UTF-8 text and updates its index in the same transaction.
func (a *App) SaveKnowledge(ctx context.Context, actor Actor, d store.KnowledgeDocument) (store.KnowledgeDocument, error) {
	if !actor.IsAdmin() {
		return d, ErrForbidden
	}
	d.Title = strings.TrimSpace(d.Title)
	d.Content = strings.TrimSpace(d.Content)
	if !validKnowledgeText(d.Title, 160) || !validKnowledgeText(d.Content, 65536) || d.Revision < 0 {
		return d, ErrBadRequest
	}
	return a.store.SaveKnowledge(ctx, actor.UserID, d)
}
func validKnowledgeText(s string, maxBytes int) bool {
	if len(s) == 0 || len(s) > maxBytes || !utf8.ValidString(s) {
		return false
	}
	for _, r := range s {
		if unicode.IsControl(r) && r != '\n' && r != '\r' && r != '\t' {
			return false
		}
	}
	return true
}

// DeleteKnowledge permanently removes the document and indexed chunks.
func (a *App) DeleteKnowledge(ctx context.Context, actor Actor, id string, revision int) error {
	if !actor.IsAdmin() {
		return ErrForbidden
	}
	if revision < 1 {
		return ErrBadRequest
	}
	return a.store.DeleteKnowledge(ctx, actor.UserID, id, revision)
}

// generateKnowledge retrieves reviewed built-ins and approved documents only.
func (a *App) generateKnowledge(ctx context.Context, actor Actor, in KnowledgeInput) (KnowledgeAnswer, error) {
	out := KnowledgeAnswer{Claims: []knowledge.Claim{}, Sources: []store.KnowledgeSource{}}
	if !actor.IsAdmin() {
		return out, ErrForbidden
	}
	in.Question = strings.TrimSpace(in.Question)
	if !validKnowledgeText(in.Question, 1000) || len(in.Previous) > 4 {
		return out, ErrBadRequest
	}
	for _, q := range in.Previous {
		if !validKnowledgeText(q, 1000) {
			return out, ErrBadRequest
		}
	}
	// Dashboard reads use existing authorized backend queries, never model tools or raw SQL.
	namedLookup := chatSubject.MatchString(in.Question) || naturalSubject.MatchString(in.Question) || naturalWhen.MatchString(in.Question) || chatPossessive.MatchString(in.Question) || chatFor.MatchString(in.Question) || questionsForPerson.MatchString(in.Question)
	if match := chatPossessive.FindStringSubmatch(in.Question); len(match) > 1 {
		switch strings.ToLower(strings.TrimSpace(match[1])) {
		case "today", "tomorrow", "yesterday", "hari ini", "besok", "kemarin":
			namedLookup = false
		}
	}
	if validWorkspaceOperation(in.Operation) || (in.Operation == "" && workspaceQuestion(in.Question) && !namedLookup) {
		return a.workspaceLookup(ctx, actor, in)
	}
	// Operational data bypasses model synthesis. Reject unsupported mutation requests locally.
	if (operationQuestion(in.Question) && !naturalSubject.MatchString(in.Question) && !naturalWhen.MatchString(in.Question) && !chatSubject.MatchString(in.Question)) || in.Operation != "" || in.Branch != "" {
		return a.operationLookup(ctx, actor, in)
	}
	// Operational questions are routed locally and never sent to Gemini.
	if in.PsychologistID != "" || in.ClientID != "" || in.LookupQuery != "" || in.LookupDate != "" || clientLookupQuestion(in.Question) {
		if len(in.LookupQuery) > 100 || (in.LookupQuery != "" && !validKnowledgeText(in.LookupQuery, 100)) {
			return out, ErrBadRequest
		}
		return a.chatLookup(ctx, actor, in)
	}
	if a.knowledge == nil {
		return out, ErrKnowledgeDisabled
	}
	safePrevious := []string{}
	for _, q := range in.Previous {
		if !clientLookupQuestion(q) && !operationQuestion(q) && !workspaceQuestion(q) {
			safePrevious = append(safePrevious, q)
		}
	}
	in.Previous = safePrevious
	if !a.beginKnowledge(actor.UserID) {
		return out, ErrKnowledgeBusy
	}
	defer a.endKnowledge()
	ctx, cancel := context.WithTimeout(ctx, 35*time.Second)
	defer cancel()
	// Retrieve current question first; expand with prior user questions only for follow-ups.
	sources, err := a.store.SearchKnowledge(ctx, in.Question)
	if err != nil {
		return out, err
	}
	if len(sources) == 0 && len(in.Previous) > 0 {
		sources, err = a.store.SearchKnowledge(ctx, strings.Join(in.Previous, " ")+" "+in.Question)
		if err != nil {
			return out, err
		}
	}
	databaseSources := sources
	builtins, err := a.SystemKnowledge(ctx, actor)
	if err != nil {
		return out, err
	}
	matched := systemMatches(in.Question, builtins)
	if len(matched) == 0 && len(in.Previous) > 0 {
		matched = systemMatches(strings.Join(in.Previous, " ")+" "+in.Question, builtins)
	}
	// Keep the existing six-excerpt bound, with implemented rules first.
	sources = append(matched, sources...)
	sources = sources[:min(6, len(sources))]
	if len(sources) == 0 {
		return out, nil
	}
	evidence := make([]knowledge.Evidence, len(sources))
	for i, s := range sources {
		origin := "approved_document"
		if s.Origin == "system" {
			origin = "system"
		}
		evidence[i] = knowledge.Evidence{ID: fmt.Sprintf("S%d", i+1), Title: s.Title, Text: s.Content, Origin: origin}
	}
	answer, err := a.knowledge.Generate(ctx, in.Question, in.Previous, evidence)
	if err != nil {
		return out, knowledge.ErrUnavailable
	}
	if err := knowledge.Validate(answer, evidence); err != nil {
		return out, err
	}
	if !answer.Found {
		return out, nil
	}
	selected := []store.KnowledgeSource{}
	used := map[string]bool{}
	for _, claim := range answer.Claims {
		if used[claim.Source] {
			continue
		}
		used[claim.Source] = true
		for i, e := range evidence {
			if e.ID == claim.Source {
				source := sources[i]
				source.Citation = e.ID
				selected = append(selected, source)
			}
		}
	}
	// Recheck source approval and revisions after the external generation call.
	current, err := a.store.KnowledgeSourcesCurrent(ctx, databaseSources)
	if err != nil {
		return out, err
	}
	if !current {
		return out, store.ErrKnowledgeConflict
	}
	// Settings may have changed while the model was running; do not return stale rules.
	if len(matched) > 0 {
		latest, e := a.SystemKnowledge(ctx, actor)
		if e != nil {
			return out, e
		}
		for i, b := range builtins {
			if latest[i].Content != b.Content {
				return out, store.ErrKnowledgeConflict
			}
		}
	}
	out.Found = true
	out.Claims = answer.Claims
	out.Sources = selected
	return out, nil
}

// KnowledgeSavedTurn is an immutable answer snapshot, never trusted as future provider evidence.
type KnowledgeSavedTurn struct {
	Question string          `json:"question"`
	Answer   KnowledgeAnswer `json:"answer"`
	At       time.Time       `json:"at"`
}

// AskKnowledge optionally saves generated Q&A to the authenticated administrator's own account.
func (a *App) AskKnowledge(ctx context.Context, actor Actor, in KnowledgeInput) (KnowledgeAnswer, error) {
	empty := KnowledgeAnswer{Claims: []knowledge.Claim{}, Sources: []store.KnowledgeSource{}}
	if !actor.IsAdmin() {
		return empty, ErrForbidden
	}
	feedbackIndex := 0
	if in.ConversationID != "" {
		if !isUUID(in.ConversationID) {
			return empty, ErrBadRequest
		}
		saved, err := a.store.KnowledgeConversationByID(ctx, actor.UserID, in.ConversationID)
		if err != nil {
			return empty, err
		}
		var turns []KnowledgeSavedTurn
		if json.Unmarshal(saved.Messages, &turns) != nil || len(turns) >= 40 {
			return empty, store.ErrKnowledgeConflict
		}
	}

	answer, err := a.generateKnowledge(ctx, actor, in)
	if err != nil {
		return answer, err
	}
	if in.ConversationID != "" {
		savedAnswer := answer
		// Live record results/identity suggestions never become a saved transcript or model evidence.
		if answer.Lookup != nil || answer.Operation != nil {
			savedAnswer.Operation = nil
			savedAnswer.Lookup = nil
			savedAnswer.Kind = "client_lookup"
			savedAnswer.Found = false
			savedAnswer.Claims = nil
			savedAnswer.Sources = nil
		}
		message, err := json.Marshal(KnowledgeSavedTurn{Question: strings.TrimSpace(in.Question), Answer: savedAnswer, At: a.clock.Now()})
		if err != nil {
			return empty, err
		}
		title := []rune(strings.TrimSpace(in.Question))
		title = title[:min(90, len(title))]
		if feedbackIndex, err = a.store.AppendKnowledgeMessage(ctx, actor.UserID, in.ConversationID, string(title), message, a.clock.Now()); err != nil {
			return empty, err
		}
	}
	if in.ConversationID != "" {
		answer.FeedbackIndex = &feedbackIndex
	}
	return answer, nil
}

// KnowledgeConversations lists the current administrator's saved conversation metadata.
func (a *App) KnowledgeConversations(ctx context.Context, actor Actor) ([]store.KnowledgeConversation, error) {
	if !actor.IsAdmin() {
		return nil, ErrForbidden
	}
	return a.store.KnowledgeConversations(ctx, actor.UserID)
}

// CreateKnowledgeConversation starts an empty private conversation.
func (a *App) CreateKnowledgeConversation(ctx context.Context, actor Actor) (store.KnowledgeConversation, error) {
	if !actor.IsAdmin() {
		return store.KnowledgeConversation{}, ErrForbidden
	}
	return a.store.CreateKnowledgeConversation(ctx, actor.UserID, a.clock.Now())
}

// KnowledgeConversation returns a private saved snapshot to its owner.
func (a *App) KnowledgeConversation(ctx context.Context, actor Actor, id string) (store.KnowledgeConversation, error) {
	if !actor.IsAdmin() {
		return store.KnowledgeConversation{}, ErrForbidden
	}
	if !isUUID(id) {
		return store.KnowledgeConversation{}, ErrBadRequest
	}
	return a.store.KnowledgeConversationByID(ctx, actor.UserID, id)
}

// PinKnowledgeConversation changes the current owner's pin flag.
func (a *App) PinKnowledgeConversation(ctx context.Context, actor Actor, id string, pinned bool) error {
	if !actor.IsAdmin() {
		return ErrForbidden
	}
	if !isUUID(id) {
		return ErrBadRequest
	}
	return a.store.PinKnowledgeConversation(ctx, actor.UserID, id, pinned)
}

// DeleteKnowledgeConversation removes only the current owner's conversation.
func (a *App) DeleteKnowledgeConversation(ctx context.Context, actor Actor, id string) error {
	if !actor.IsAdmin() {
		return ErrForbidden
	}
	if !isUUID(id) {
		return ErrBadRequest
	}
	return a.store.DeleteKnowledgeConversation(ctx, actor.UserID, id)
}
