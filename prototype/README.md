## Clickable prototype

The interactive, responsive UI prototype is available at `/prototype/` when the Node application is running. It uses sample data in the browser and supports role preview, navigation, job status changes, customer search, appointment/job/customer/estimate/invoice creation, demo invoice payment and estimate approval, and local image previews.

```bash
npm install
# Start the API as usual after configuring .env and PostgreSQL
npm start
# Open http://localhost:3000/prototype/
```

This is a front-end mockup only. Prototype actions are not persisted to PostgreSQL, payments are not sent to Stripe, and photo previews are not uploaded to the private photo API.
