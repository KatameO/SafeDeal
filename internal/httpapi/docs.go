package httpapi

import (
	_ "embed"
	"net/http"
)

//go:embed openapi.json
var spec []byte

func docs(mux *http.ServeMux) {
	mux.HandleFunc("GET /openapi.json", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		w.Write(spec)
	})
	mux.HandleFunc("GET /docs/{$}", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		w.Write([]byte(`<!doctype html><html lang="ru"><meta charset="utf-8"><title>SafeDeal API</title>
 <link rel="stylesheet" href="/docs/swagger-ui.css"><div id="swagger"></div>
 <script src="/docs/swagger-ui-bundle.js"></script>
 <script>SwaggerUIBundle({url:"/openapi.json",dom_id:"#swagger",validatorUrl:null,deepLinking:true})</script></html>`))
	})
	for _, file := range []string{"swagger-ui.css", "swagger-ui-bundle.js"} {
		mux.HandleFunc("GET /docs/"+file, func(w http.ResponseWriter, r *http.Request) {
			http.ServeFile(w, r, "node_modules/swagger-ui-dist/"+file)
		})
	}
}
