package main

import (
	"fmt"
	"net/http"
	"strings"
)

// Défi "curl-moi ça": terminal clients get 80-column text/plain.
const termWidth = 80

var terminalAgents = []string{"curl/", "wget/", "httpie/", "xh/", "powershell/"}

func isTerminal(r *http.Request) bool {
	if r.URL.Query().Get("format") == "text" {
		return true
	}
	ua := strings.ToLower(r.UserAgent())
	for _, a := range terminalAgents {
		if strings.HasPrefix(ua, a) || strings.Contains(ua, " "+a) {
			accept := r.Header.Get("Accept")
			// curl sends "*/*"; respect clients explicitly asking for JSON.
			return !strings.Contains(accept, "application/json")
		}
	}
	accept := r.Header.Get("Accept")
	return strings.HasPrefix(accept, "text/plain") && !strings.Contains(accept, "text/html")
}

func writeText(w http.ResponseWriter, status int, body string) {
	w.Header().Set("Content-Type", "text/plain; charset=utf-8")
	w.Header().Set("Vary", "User-Agent, Accept")
	w.WriteHeader(status)
	fmt.Fprint(w, body)
}

// wrap word-wraps text so no line exceeds width runes.
func wrap(s string, width int) string {
	var out []string
	for _, para := range strings.Split(s, "\n") {
		words := strings.Fields(para)
		if len(words) == 0 {
			out = append(out, "")
			continue
		}
		line := ""
		for _, w := range words {
			for runeLen(w) > width { // hard-split very long words
				if line != "" {
					out = append(out, line)
					line = ""
				}
				r := []rune(w)
				out = append(out, string(r[:width]))
				w = string(r[width:])
			}
			switch {
			case line == "":
				line = w
			case runeLen(line)+1+runeLen(w) <= width:
				line += " " + w
			default:
				out = append(out, line)
				line = w
			}
		}
		out = append(out, line)
	}
	return strings.Join(out, "\n")
}

func runeLen(s string) int { return len([]rune(s)) }

func rule(ch string) string { return strings.Repeat(ch, termWidth) }

func center(s string) string {
	n := runeLen(s)
	if n >= termWidth {
		return s
	}
	return strings.Repeat(" ", (termWidth-n)/2) + s
}

func box(title string) string {
	inner := termWidth - 4
	t := title
	if runeLen(t) > inner {
		t = string([]rune(t)[:inner])
	}
	pad := inner - runeLen(t)
	return "+" + strings.Repeat("-", termWidth-2) + "+\n" +
		"| " + strings.Repeat(" ", pad/2) + t + strings.Repeat(" ", pad-pad/2) + " |\n" +
		"+" + strings.Repeat("-", termWidth-2) + "+"
}

func renderHomeText(items []Item) string {
	var b strings.Builder
	b.WriteString(box("NUIT DE L'INFO 2026 - version terminal") + "\n\n")
	b.WriteString(wrap("Vous consultez le site avec un client terminal. Même contenu, mêmes données, en texte brut sur 80 colonnes.", termWidth) + "\n\n")
	b.WriteString(renderItemsText(items))
	b.WriteString("\n" + rule("-") + "\n")
	b.WriteString(wrap("Commandes : curl HOST/api/items | curl HOST/api/items/1 | curl HOST/api/health", termWidth) + "\n")
	return b.String()
}

func renderItemsText(items []Item) string {
	var b strings.Builder
	b.WriteString(fmt.Sprintf("ÉLÉMENTS (%d)\n%s\n", len(items), rule("=")))
	for _, it := range items {
		b.WriteString(renderItemText(it))
		b.WriteString(rule("-") + "\n")
	}
	return b.String()
}

func renderItemText(it Item) string {
	var b strings.Builder
	b.WriteString(wrap(fmt.Sprintf("#%s  %s", it.ID, it.Title), termWidth) + "\n")
	if it.Description != "" {
		b.WriteString(wrap(it.Description, termWidth) + "\n")
	}
	if len(it.Tags) > 0 {
		b.WriteString(wrap("tags: "+strings.Join(it.Tags, ", "), termWidth) + "\n")
	}
	b.WriteString("créé le " + it.CreatedAt.Format("2006-01-02 15:04 MST") + "\n")
	return b.String()
}
