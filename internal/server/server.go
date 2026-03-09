package server

import (
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"

	"urbek-planner-v3/internal/optimizer"
)

type optimizeJobRequest struct {
	Width  int                    `json:"width"`
	Height int                    `json:"height"`
	Defs   optimizer.BuildingDefs `json:"defs"`
}

type job struct {
	ID         string            `json:"jobId"`
	Status     string            `json:"status"`
	StartedAt  *time.Time        `json:"startedAt,omitempty"`
	FinishedAt *time.Time        `json:"finishedAt,omitempty"`
	Error      string            `json:"error,omitempty"`
	Result     *optimizer.Result `json:"result,omitempty"`
}

type jobManager struct {
	mu   sync.RWMutex
	jobs map[string]*job
}

func newJobManager() *jobManager {
	return &jobManager{jobs: map[string]*job{}}
}

func (m *jobManager) create(req optimizeJobRequest) *job {
	item := &job{
		ID:     randomID(),
		Status: "queued",
	}

	m.mu.Lock()
	m.jobs[item.ID] = item
	m.mu.Unlock()

	go func() {
		started := time.Now().UTC()
		m.mu.Lock()
		item.Status = "running"
		item.StartedAt = &started
		m.mu.Unlock()

		result, err := optimizer.Run(req.Width, req.Height, req.Defs)

		finished := time.Now().UTC()
		m.mu.Lock()
		defer m.mu.Unlock()
		item.FinishedAt = &finished
		if err != nil {
			item.Status = "failed"
			item.Error = err.Error()
			return
		}
		item.Status = "completed"
		item.Result = &result
	}()

	return item
}

func (m *jobManager) get(id string) (*job, bool) {
	m.mu.RLock()
	defer m.mu.RUnlock()
	item, ok := m.jobs[id]
	if !ok {
		return nil, false
	}
	copy := *item
	return &copy, true
}

func NewHandler(distDir string) http.Handler {
	manager := newJobManager()
	mux := http.NewServeMux()

	mux.HandleFunc("/api/optimize/jobs", func(w http.ResponseWriter, r *http.Request) {
		if r.Method == http.MethodOptions {
			w.WriteHeader(http.StatusNoContent)
			return
		}
		if r.Method != http.MethodPost {
			writeError(w, http.StatusMethodNotAllowed, "method not allowed")
			return
		}

		var req optimizeJobRequest
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
			writeError(w, http.StatusBadRequest, "invalid json body")
			return
		}
		if req.Width < 1 || req.Height < 1 {
			writeError(w, http.StatusBadRequest, "width and height must be at least 1")
			return
		}
		if len(req.Defs) == 0 {
			writeError(w, http.StatusBadRequest, "defs must not be empty")
			return
		}

		item := manager.create(req)
		writeJSON(w, http.StatusAccepted, map[string]any{
			"jobId":  item.ID,
			"status": item.Status,
		})
	})

	mux.HandleFunc("/api/optimize/jobs/", func(w http.ResponseWriter, r *http.Request) {
		if r.Method == http.MethodOptions {
			w.WriteHeader(http.StatusNoContent)
			return
		}
		if r.Method != http.MethodGet {
			writeError(w, http.StatusMethodNotAllowed, "method not allowed")
			return
		}

		id := strings.TrimPrefix(r.URL.Path, "/api/optimize/jobs/")
		if id == "" || strings.Contains(id, "/") {
			writeError(w, http.StatusNotFound, "job not found")
			return
		}
		item, ok := manager.get(id)
		if !ok {
			writeError(w, http.StatusNotFound, "job not found")
			return
		}
		writeJSON(w, http.StatusOK, item)
	})

	mux.Handle("/", spaHandler(distDir))
	return withCORS(mux)
}

func spaHandler(distDir string) http.Handler {
	fileServer := http.FileServer(http.Dir(distDir))
	indexPath := filepath.Join(distDir, "index.html")

	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if strings.HasPrefix(r.URL.Path, "/api/") {
			http.NotFound(w, r)
			return
		}

		cleanPath := filepath.Clean(strings.TrimPrefix(r.URL.Path, "/"))
		if cleanPath == "." || cleanPath == "" {
			if _, err := os.Stat(indexPath); err == nil {
				http.ServeFile(w, r, indexPath)
				return
			}
			writeError(w, http.StatusServiceUnavailable, "frontend assets not built; run npm run build:client")
			return
		}

		filePath := filepath.Join(distDir, cleanPath)
		if info, err := os.Stat(filePath); err == nil && !info.IsDir() {
			fileServer.ServeHTTP(w, r)
			return
		}

		if _, err := os.Stat(indexPath); err == nil {
			http.ServeFile(w, r, indexPath)
			return
		}
		writeError(w, http.StatusNotFound, "not found")
	})
}

func withCORS(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Access-Control-Allow-Origin", "*")
		w.Header().Set("Access-Control-Allow-Headers", "Content-Type")
		w.Header().Set("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
		next.ServeHTTP(w, r)
	})
}

func writeJSON(w http.ResponseWriter, status int, body any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(body)
}

func writeError(w http.ResponseWriter, status int, message string) {
	writeJSON(w, status, map[string]string{"error": message})
}

func randomID() string {
	var buf [16]byte
	if _, err := rand.Read(buf[:]); err != nil {
		panic(err)
	}
	return hex.EncodeToString(buf[:])
}
