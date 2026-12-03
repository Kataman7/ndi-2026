package main

// Défi "IA qu'à demander": a minimal MCP server (Streamable HTTP transport,
// JSON responses) written with the standard library only.
// Spec: https://modelcontextprotocol.io/specification
//
// Test it:  npx @modelcontextprotocol/inspector  -> URL http://localhost:8080/mcp
// Or in Claude / any MCP client, add a remote server pointing at /mcp.

import (
	"encoding/json"
	"fmt"
	"net/http"
	"strings"
)

const mcpProtocolVersion = "2025-06-18"

type rpcRequest struct {
	JSONRPC string          `json:"jsonrpc"`
	ID      json.RawMessage `json:"id,omitempty"`
	Method  string          `json:"method"`
	Params  json.RawMessage `json:"params,omitempty"`
}

type rpcError struct {
	Code    int    `json:"code"`
	Message string `json:"message"`
}

type rpcResponse struct {
	JSONRPC string          `json:"jsonrpc"`
	ID      json.RawMessage `json:"id"`
	Result  any             `json:"result,omitempty"`
	Error   *rpcError       `json:"error,omitempty"`
}

type mcpTool struct {
	Name        string         `json:"name"`
	Description string         `json:"description"`
	InputSchema map[string]any `json:"inputSchema"`
	handler     func(args map[string]any) (string, error)
}

func obj(props map[string]any, required ...string) map[string]any {
	s := map[string]any{"type": "object", "properties": props}
	if len(required) > 0 {
		s["required"] = required
	}
	return s
}

func str(desc string) map[string]any { return map[string]any{"type": "string", "description": desc} }

func (a *App) mcpTools() []mcpTool {
	return []mcpTool{
		{
			Name: "list_items", Description: "List all items, optionally filtered by a search query.",
			InputSchema: obj(map[string]any{"query": str("Optional text to search in title, description and tags")}),
			handler: func(args map[string]any) (string, error) {
				return toJSON(a.store.List(toString(args["query"])))
			},
		},
		{
			Name: "get_item", Description: "Get one item by its id.",
			InputSchema: obj(map[string]any{"id": str("Item id")}, "id"),
			handler: func(args map[string]any) (string, error) {
				it, err := a.store.Get(toString(args["id"]))
				if err != nil {
					return "", err
				}
				return toJSON(it)
			},
		},
		{
			Name: "create_item", Description: "Create a new item.",
			InputSchema: obj(map[string]any{
				"title":       str("Title (required)"),
				"description": str("Description"),
				"tags":        map[string]any{"type": "array", "items": map[string]any{"type": "string"}},
			}, "title"),
			handler: func(args map[string]any) (string, error) {
				in := Item{Title: toString(args["title"]), Description: toString(args["description"])}
				if raw, ok := args["tags"].([]any); ok {
					for _, t := range raw {
						in.Tags = append(in.Tags, toString(t))
					}
				}
				it, err := a.store.Create(in)
				if err != nil {
					return "", err
				}
				a.log.Info("item created via MCP", "component", "mcp", "item_id", it.ID)
				return toJSON(it)
			},
		},
		{
			Name: "search_logs", Description: "Search application logs (admin). Useful to diagnose errors.",
			InputSchema: obj(map[string]any{
				"level":     str("Minimum level: DEBUG, INFO, WARN, ERROR"),
				"component": str("Component name, e.g. http, api, mcp"),
				"query":     str("Free text search"),
			}),
			handler: func(args map[string]any) (string, error) {
				return toJSON(a.logs.Search(LogFilter{Level: toString(args["level"]), Component: toString(args["component"]), Query: toString(args["query"]), Limit: 50}))
			},
		},
	}
}

func (a *App) handleMCP(w http.ResponseWriter, r *http.Request) {
	switch r.Method {
	case http.MethodPost:
	case http.MethodGet:
		// No server-initiated SSE stream in this minimal server.
		http.Error(w, "SSE stream not supported", http.StatusMethodNotAllowed)
		return
	case http.MethodDelete:
		w.WriteHeader(http.StatusNoContent)
		return
	default:
		http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
		return
	}

	var req rpcRequest
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 1<<20)).Decode(&req); err != nil {
		writeJSON(w, http.StatusBadRequest, rpcResponse{JSONRPC: "2.0", ID: json.RawMessage("null"), Error: &rpcError{-32700, "parse error"}})
		return
	}
	// Notifications (no id) get 202 Accepted with no body.
	if len(req.ID) == 0 {
		w.WriteHeader(http.StatusAccepted)
		return
	}
	res := rpcResponse{JSONRPC: "2.0", ID: req.ID}
	result, rerr := a.dispatchMCP(req)
	if rerr != nil {
		res.Error = rerr
		a.log.WarnContext(r.Context(), "mcp error", "component", "mcp", "method", req.Method, "error", rerr.Message)
	} else {
		res.Result = result
	}
	writeJSON(w, http.StatusOK, res)
}

func (a *App) dispatchMCP(req rpcRequest) (any, *rpcError) {
	switch req.Method {
	case "initialize":
		return map[string]any{
			"protocolVersion": mcpProtocolVersion,
			"capabilities":    map[string]any{"tools": map[string]any{}},
			"serverInfo":      map[string]any{"name": "ndi-2026", "version": "0.1.0"},
			"instructions":    "Tools to read and manage this site's items and to search its logs.",
		}, nil
	case "ping":
		return map[string]any{}, nil
	case "tools/list":
		return map[string]any{"tools": a.mcpTools()}, nil
	case "tools/call":
		var p struct {
			Name      string         `json:"name"`
			Arguments map[string]any `json:"arguments"`
		}
		if err := json.Unmarshal(req.Params, &p); err != nil {
			return nil, &rpcError{-32602, "invalid params"}
		}
		for _, t := range a.mcpTools() {
			if t.Name == p.Name {
				text, err := t.handler(p.Arguments)
				if err != nil {
					// Tool errors are reported in the result, per spec.
					return map[string]any{"content": []map[string]any{{"type": "text", "text": err.Error()}}, "isError": true}, nil
				}
				return map[string]any{"content": []map[string]any{{"type": "text", "text": text}}}, nil
			}
		}
		return nil, &rpcError{-32602, "unknown tool: " + p.Name}
	default:
		return nil, &rpcError{-32601, "method not found: " + req.Method}
	}
}

func toJSON(v any) (string, error) {
	b, err := json.MarshalIndent(v, "", "  ")
	return string(b), err
}

func toString(v any) string {
	switch t := v.(type) {
	case nil:
		return ""
	case string:
		return strings.TrimSpace(t)
	default:
		return fmt.Sprint(t)
	}
}
