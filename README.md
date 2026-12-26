# Wirefinch · Salon scheduling and daily reporting

Two clients ask for noon. Maya has a haircut booked, Zoha is free and Ina specialises in other services. The scheduler offers Zoha, keeps Maya’s chair reserved and leaves Ina out of the haircut choices.

This is the scheduling engine behind my salon prototype. It includes a local SQLite example with fictional bookings, five services and three stylists. No account, API key or package installation is required.

## What happened today?

An owner needs to know which appointments were completed, which are still on the calendar and which were missed. The [sample spreadsheet](example.csv) contains six fictional visits. The report keeps the values separate so cancelled visits never inflate the totals.

| Status | Visits | Service value |
| --- | ---: | ---: |
| Completed | 2 | PKR 6,500 |
| Still booked | 2 | PKR 14,000 |
| No-show | 1 | Excluded |
| Cancelled | 1 | Excluded |

Service values use the menu price at booking time. They do not measure cash collected. The exports omit customer names, contact details and booking references.

## Run locally

From the root of this repository with Node.js 24 installed, run

```sh
node demo.mjs
node report.mjs
node --test
```

Open **studio-output/day.html** for the daily report or import **studio-output/day.csv** into Excel or Google Sheets. The [report example](report.mjs) stores the fictional schedule in a local SQLite file. Run it again to reopen the same appointments and regenerate both files. The sample output directory is ignored by Git. Use fictional records only.

The original demo uses an in-memory database and a fixed Saturday morning in Pakistan. It books a haircut for PKR 3,500, checks another stylist’s availability, reschedules the visit and cancels it. Closing the process clears the data.

## What the tests cover

- Only eligible stylists appear, with time for the full service between breaks and shifts.
- One SQL statement checks for overlap and writes a visit. Two stylists can take separate bookings at the same time.
- A revision check protects reschedules and cancellations from stale edits.
- Workspace IDs separate calendars. The host application must supply the authenticated workspace.
- Staff can record completion or a no-show once a visit has started.
- [Reporting tests](report.test.mjs) check reopening a file, isolation by workspace and date, data minimization and status totals.

See the [scheduling code](salon.mjs), [schema](schema.sql) and [tests](salon.test.mjs). This sample excludes the hosted interface, authentication, payments and messaging.

For a walkthrough with your own service menu, [contact Wirefinch](mailto:moiz.automations@gmail.com).
