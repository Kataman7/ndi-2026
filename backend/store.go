package main

import (
	"errors"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"
)

// Item is a generic placeholder resource. Rename / reshape it once the
// national subject is known (e.g. "Event", "Booking", "Article"...).
type Item struct {
	ID          string    `json:"id"`
	Title       string    `json:"title"`
	Description string    `json:"description"`
	Tags        []string  `json:"tags"`
	CreatedAt   time.Time `json:"created_at"`
}

var ErrNotFound = errors.New("not found")
var ErrInvalid = errors.New("title is required")

type Store struct {
	mu    sync.RWMutex
	items map[string]Item
	seq   int
}

func NewStore() *Store {
	s := &Store{items: map[string]Item{}}
	s.Create(Item{Title: "Bienvenue à la Nuit de l'Info", Description: "Premier élément de démo.", Tags: []string{"demo"}})
	s.Create(Item{Title: "Deuxième élément", Description: "Remplacez ce modèle par le sujet national.", Tags: []string{"demo", "todo"}})
	return s
}

func (s *Store) Create(in Item) (Item, error) {
	in.Title = strings.TrimSpace(in.Title)
	if in.Title == "" {
		return Item{}, ErrInvalid
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	s.seq++
	in.ID = strconv.Itoa(s.seq)
	in.CreatedAt = time.Now().UTC()
	if in.Tags == nil {
		in.Tags = []string{}
	}
	s.items[in.ID] = in
	return in, nil
}

func (s *Store) Get(id string) (Item, error) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	it, ok := s.items[id]
	if !ok {
		return Item{}, ErrNotFound
	}
	return it, nil
}

func (s *Store) Delete(id string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	if _, ok := s.items[id]; !ok {
		return ErrNotFound
	}
	delete(s.items, id)
	return nil
}

// List returns items sorted by creation order, optionally filtered by a
// case-insensitive query on title, description and tags.
func (s *Store) List(query string) []Item {
	q := strings.ToLower(strings.TrimSpace(query))
	s.mu.RLock()
	out := make([]Item, 0, len(s.items))
	for _, it := range s.items {
		if q == "" || matches(it, q) {
			out = append(out, it)
		}
	}
	s.mu.RUnlock()
	sort.Slice(out, func(i, j int) bool {
		a, _ := strconv.Atoi(out[i].ID)
		b, _ := strconv.Atoi(out[j].ID)
		return a < b
	})
	return out
}

func matches(it Item, q string) bool {
	if strings.Contains(strings.ToLower(it.Title), q) || strings.Contains(strings.ToLower(it.Description), q) {
		return true
	}
	for _, t := range it.Tags {
		if strings.Contains(strings.ToLower(t), q) {
			return true
		}
	}
	return false
}
