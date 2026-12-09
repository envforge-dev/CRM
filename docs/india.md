# India CRM

New self-hosted workspaces start with India, INR and Asia/Kolkata. English is the default installation language and uses the upstream English catalogue. Users can choose a language in their profile. For an existing workspace, set **Settings → Company → Country → India**, review currency and time zone, and save. The change applies to new records. Historical amounts retain their stored currency.

The contact form accepts Indian national phone numbers and international numbers with a country code. The address form shows **PIN code** and **State or union territory**. The optional customer reference is an internal identifier. Each business can configure its own branding, contact fields, pipeline stages, team roles, and follow-up settings. The onboarding wizard includes **Bookings and deposits** alongside the existing industry templates.

## Move data from another CRM

1. Export contacts, companies and deals from the source CRM. Preserve the source deal record ID and store phone numbers as text before exporting.
2. Import contacts from **Contacts** using a UTF-8 CSV. Import companies and people from **Imports** using CSV or XLSX when the B2B module is enabled. That importer provides a column-mapping screen and a preview.
3. On the deal board, choose **Import spreadsheet → Migrate deals from another CRM** and pick the destination pipeline. Choose the UTF-8 CSV and enter a consistent name for the source CRM.
4. Map the source columns. For stages or owners that need explicit mapping, enter one pair per line, such as `Proposal Sent=Quote sent` or `Sales Team=<workspace user UUID>`. The import accepts open destination stages. Preview the first batch, correct issues and then import. Download the CSV report to review skips and rejected rows.
5. On retry, use the same source CRM name and source deal IDs. Existing deals are skipped, including when an earlier import was interrupted. Closed deals, activities, email archives and attachments require separate migration. For company exports without registration identifiers, reconcile repeated company names manually.

## Collect an INR deposit

1. Enable the payment-links module and configure one Razorpay merchant for the installation. Bind it with `RAZORPAY_ORGANIZATION_ID`. Set `RAZORPAY_ACCOUNT_ID`, `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET` and `RAZORPAY_WEBHOOK_SECRET` in the application environment. Use an externally reachable HTTPS application URL.
2. In the Razorpay dashboard, register `https://your-crm.example/api/v1/webhooks/pagamento/razorpay` for `payment_link.paid` with the same webhook secret.
3. Open the customer's conversation and select **Deposit link**. Enter the deposit in rupees and share the resulting Razorpay link. UPI is available through standard payment links when enabled by the merchant. The CRM records payment only after the signed event confirms the expected full deposit amount.
4. If the conversation's contact has one open deal, the existing payment workflow attempts to move it to the pipeline's won stage. Set that stage to **Booked** for the booking workflow and configure any kickoff follow-up in the existing stage automation.

India's country profile omits legal citations pending review. This edition uses the repository's existing privacy workflow.
