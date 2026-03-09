package main

import (
	"log"
	"net/http"
	"os"

	"urbek-planner-v3/internal/server"
)

func main() {
	port := os.Getenv("PORT")
	if port == "" {
		port = "8080"
	}

	handler := server.NewHandler("dist")
	log.Printf("urbek server listening on :%s", port)
	if err := http.ListenAndServe(":"+port, handler); err != nil {
		log.Fatal(err)
	}
}
