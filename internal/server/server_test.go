package server

import (
	"bytes"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"
)

func TestOptimizeJobLifecycle(t *testing.T) {
	handler := NewHandler("../../dist")
	body, err := json.Marshal(map[string]any{
		"width":  12,
		"height": 12,
		"defs": map[string]any{
			"farm": map[string]any{
				"production":  map[string]int{"food": 22},
				"constraints": map[string]int{"road_distance_max": 5},
			},
		},
	})
	if err != nil {
		t.Fatal(err)
	}

	createReq := httptest.NewRequest(http.MethodPost, "/api/optimize/jobs", bytes.NewReader(body))
	createRes := httptest.NewRecorder()
	handler.ServeHTTP(createRes, createReq)
	if createRes.Code != http.StatusAccepted {
		t.Fatalf("expected 202, got %d", createRes.Code)
	}

	var created struct {
		JobID string `json:"jobId"`
	}
	if err := json.Unmarshal(createRes.Body.Bytes(), &created); err != nil {
		t.Fatal(err)
	}
	if created.JobID == "" {
		t.Fatal("expected job id")
	}

	var statusRes *httptest.ResponseRecorder
	var payload struct {
		Result *struct {
			Stats struct {
				Active int `json:"active"`
			} `json:"stats"`
			Counts []struct {
				Type string `json:"type"`
			} `json:"counts"`
			BuildingStates []struct {
				Active bool `json:"active"`
			} `json:"buildingStates"`
		} `json:"result"`
	}
	for range 60 {
		time.Sleep(10 * time.Millisecond)
		req := httptest.NewRequest(http.MethodGet, "/api/optimize/jobs/"+created.JobID, nil)
		statusRes = httptest.NewRecorder()
		handler.ServeHTTP(statusRes, req)
		if statusRes.Code != http.StatusOK {
			t.Fatalf("expected 200, got %d", statusRes.Code)
		}
		if err := json.Unmarshal(statusRes.Body.Bytes(), &payload); err != nil {
			t.Fatal(err)
		}
		if bytes.Contains(statusRes.Body.Bytes(), []byte(`"completed"`)) {
			break
		}
	}

	if statusRes == nil || !bytes.Contains(statusRes.Body.Bytes(), []byte(`"result"`)) {
		t.Fatal("expected completed job response")
	}
	if payload.Result == nil || payload.Result.Stats.Active == 0 {
		t.Fatal("expected result stats in completed job response")
	}
	if len(payload.Result.Counts) == 0 || len(payload.Result.BuildingStates) == 0 {
		t.Fatal("expected result metadata in completed job response")
	}
}

func TestOptimizeJobRejectsInvalidJSON(t *testing.T) {
	handler := NewHandler("../../dist")
	req := httptest.NewRequest(http.MethodPost, "/api/optimize/jobs", bytes.NewBufferString("{"))
	res := httptest.NewRecorder()
	handler.ServeHTTP(res, req)
	if res.Code != http.StatusBadRequest {
		t.Fatalf("expected 400, got %d", res.Code)
	}
}

func TestOptimizeJobRejectsUnknownJob(t *testing.T) {
	handler := NewHandler("../../dist")
	req := httptest.NewRequest(http.MethodGet, "/api/optimize/jobs/missing", nil)
	res := httptest.NewRecorder()
	handler.ServeHTTP(res, req)
	if res.Code != http.StatusNotFound {
		t.Fatalf("expected 404, got %d", res.Code)
	}
}
