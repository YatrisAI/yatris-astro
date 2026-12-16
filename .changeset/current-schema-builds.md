---
"@yatris/astro": minor
---

A paired site in `immediate` schema mode builds with the schema the CMS has now, not the copy its repository last synced (YatrisCMS#670). A select option added in the CMS and used in an item at once no longer fails every build until someone runs `yatris schema sync` and commits the result. The build reads `GET {YATRIS_DELIVERY_ENDPOINT}/schema` and serves the modules generated from it in place of `src/generated/*`; no file is written. Without an answer it uses the committed files and warns. Sites in `revisioned` mode are unchanged.
