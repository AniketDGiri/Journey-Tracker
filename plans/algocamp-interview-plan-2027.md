# AlgoCamp high-level design plan, 2027

**Goal:** a senior software engineer offer above ₹60–70 lakh by the end of December 2027.

**Your time:** Monday to Friday, 3 hours a day. 1.5 hours for high-level system design and 1.5 hours for DSA. Weekends are for family, and nothing here depends on them.

**Starting point:** a clean slate. Nothing is marked, including lessons you've watched before. Low-level design is set aside for now.

## 1. How to use this plan

1. **Take the next line in section 5.** That's the only thing to think about.
2. **Go through it.** If you've watched it before, recall what you remember, then review only what you forgot. If it's new, study it normally.
3. **Tick "Done + 1st revision"** when you can explain it without notes. One tick covers both.
4. **Revise it again** 3, 14, 30 and 90 days after that tick, and tick each one.
5. **Finished early? Start the next line.** Lessons you've seen should go faster, and that moves everything forward.

"Sessions" is how many days of new learning a line takes when it's completely new. One session is 20 minutes of watching or reading, then 30 minutes of notes. 20 minutes at your desk cover about 15 minutes of video, because you pause and go back. The Primer reading of a lecture is counted too: 10 minutes of text fills one session, with time to understand it, take notes and try it yourself. These are my estimates, not measurements, so adjust them after the first few lectures. "About" means the course doesn't show the full length, so I guessed.

In the app, log each day's watching and notes on the current line. Each session is one box: half fills for the 20 minutes watched, half for the 30 minutes of notes, and it turns green when both are done. You can take lectures in any order: plan any of them for any day, and it shows in Quests, Week Plan, the Planner and To-do.

## 2. Your day

### System design: 1.5 hours

| | Monday – Thursday | Friday |
|---|---|---|
| First | 20 min: revise something you've already ticked | 20 min: revise, only if something is due |
| Then | 20 min: watch the current line | 40 min: design one interview question on a blank page |
| Then | **30 min: write notes on it** | 10 min: score it |
| Last | 20 min: understand it deeply | 20 min: compare it with a good answer and list your gaps |

**Friday has no lecture.** It is only for designing a system asked in interviews. If every design so far has been tried, design the one you haven't touched for longest again. The app plans no lectures on Fridays.

Stop at 20 minutes, even in the middle. Continue from there tomorrow.

Use the last 20 minutes for YouTube, an AI tool, a diagram, or explaining the topic aloud. If the topic was easy, work on last Friday's gaps or carry on with the current line.

In the first few days there's nothing to revise yet. Use that time for the current line.

### DSA: 1.5 hours

- 30 minutes: revise one or two earlier problems, before anything new
- 60 minutes: one new problem on Monday to Wednesday (Monday with a new concept). Thursday and Friday have no new problem: solve older ones again, on Friday with a timer

A problem solved with help comes back on days 3, 14 and 45, one solved alone on days 14 and 60. After that it is kept fresh: the topic you haven't touched for longest comes back when a day has room. Anything mostly forgotten comes back in 3 days. If more than 5 revisions are waiting, do only revisions that day.
- From May, twice a month, swap the new problem for an AI-assisted coding exercise: fix a bug and add a feature in code you don't know

### Catch-up week (every fifth week)

| Monday – Thursday | Friday |
|---|---|
| 40 min revision, 50 min on topics you haven't fully understood | 60 min mock, ideally with another person, then 30 min on feedback |

Also write two behavioral stories from your own work in each catch-up week.

## 3. When a topic takes longer

This will happen often, and the plan expects it. Many videos only give an overview.

1. **Same week:** use the last 20 minutes of each day. That's 80 minutes a week. Your notes time helps here too.
2. **Still unclear by Friday:** write the exact question in your Parking Lot, leave the line unticked, and carry on.
3. **Catch-up week:** come back to it, then tick it.
4. **Still unclear after that:** leave it and come back after the mocks. The dates of what follows stay the same.

Topics likely to need extra time: isolation levels, sharding, Kafka delivery guarantees, consistency models, sagas and Raft.

## 4. The year

| Dates, if everything is new | Focus |
|---|---|
| 28 Dec – 23 Aug | Cycles 1 to 4, one session a day from Monday to Thursday |
| 24 Aug – 27 Aug | Start of cycle 5 |
| 30 Aug – 26 Sep | No new topics. Revision, two mocks a week, resume, referrals |
| From 27 Sep | Apply and interview, keeping one mock a week, while you do cycle 5 (to 3 Nov) and cycle 6 (to 14 Dec) |
| 15 Dec – 25 Jan 2028 | Cycle 7, only if you still need it |

The six catch-up weeks (every fifth week until the end of July) have no new lectures, so the dates already hold some slack. Holidays are not taken out.

**At full time, the whole course doesn't fit before you apply.** It is 186 sessions, and about 116 lecture days fit before September. So apply after cycle 4 and don't wait for the rest. Lectures you've seen before take fewer sessions: tick them as soon as you can explain them, and every later date moves forward. The app works these dates out again each day.

**Before the mocks, bring forward from cycle 5:** Top-K, Uber and Job scheduler. They are asked often, and lectures can be taken in any order. They take 14 sessions, so make room by leaving Two Generals, Saga and CQRS and part of Transactions for later.

**Notice period:** to have *joined* by 31 December with a 90-day notice period, you need to accept an offer by about the end of September. These dates don't allow that if everything is new, so expect an offer by December and joining in early 2028.

## 5. The checklist

† Try this design on a blank page before its lesson. At the usual pace, the Friday list already puts it first. If you get ahead, use that day's session for the attempt.

*Italic* designs have no dedicated lesson that I could find in the course. Learn them from other resources after you try them.

### Cycle 1: Foundations (28 Dec – 9 Mar)

| # | Lesson | Video | Total time | Sessions | Done + 1st revision | Day 3 | Day 14 | Day 30 | Day 90 |
|---|---|---|---|---|---|---|---|---|---|
| 1 | Estimation and scalability | about 1h 20m | 6h 40m | 8 | ☐ | ☐ | ☐ | ☐ | ☐ |
| 2 | Load balancers | 51m | 4h 10m | 5 | ☐ | ☐ | ☐ | ☐ | ☐ |
| 3 | URL shortener † | about 1h | 5h | 6 | ☐ | ☐ | ☐ | ☐ | ☐ |
| 4 | Rate limiter † | 1h 25m | 5h 50m | 7 | ☐ | ☐ | ☐ | ☐ | ☐ |
| 5 | Databases for scale, part 1 (videos 1–15) | 1h 40m | 6h 40m | 8 | ☐ | ☐ | ☐ | ☐ | ☐ |

| Friday | Design from a blank page | Score | Day 3 | Day 14 | Day 30 | Day 90 |
|---|---|---|---|---|---|---|
| 1 | URL shortener: your starting score | __ | – | – | – | – |
| 2 | Rate limiter | __ | – | – | – | – |
| 3 | URL shortener again: see the improvement | __ | – | – | – | – |
| 4 | Key-value store | __ | – | – | – | – |

**Catch-up week:** Caching strategies, plus mock 1 on Friday ☐

### Cycle 2: Data and bookings (10 Mar – 4 May)

| # | Lesson | Video | Total time | Sessions | Done + 1st revision | Day 3 | Day 14 | Day 30 | Day 90 |
|---|---|---|---|---|---|---|---|---|---|
| 6 | Key-value store † | 50m | 4h 10m | 5 | ☐ | ☐ | ☐ | ☐ | ☐ |
| 7 | Databases for scale, part 2 (videos 16–28) | 1h 48m | 6h 40m | 8 | ☐ | ☐ | ☐ | ☐ | ☐ |
| 8 | Transactions and isolation levels | 2h 37m | 9h 10m | 11 | ☐ | ☐ | ☐ | ☐ | ☐ |
| 9 | Hotel booking † | about 1h | 3h 20m | 4 | ☐ | ☐ | ☐ | ☐ | ☐ |

| Friday | Design from a blank page | Score | Day 3 | Day 14 | Day 30 | Day 90 |
|---|---|---|---|---|---|---|
| 5 | *Game leaderboard* | __ | ☐ | ☐ | ☐ | ☐ |
| 6 | *Book seller / price comparison* | __ | ☐ | ☐ | ☐ | ☐ |
| 7 | Hotel booking | __ | – | – | – | – |
| 8 | *Ticket booking* | __ | ☐ | ☐ | ☐ | ☐ |

**Catch-up week:** Isolation levels and locking, plus mock 2 on Friday ☐

### Cycle 3: Messaging and consistency (5 May – 5 Jul)

| # | Lesson | Video | Total time | Sessions | Done + 1st revision | Day 3 | Day 14 | Day 30 | Day 90 |
|---|---|---|---|---|---|---|---|---|---|
| 10 | Kafka and async systems | 2h 51m | 10h | 12 | ☐ | ☐ | ☐ | ☐ | ☐ |
| 11 | News feed † | about 1h | 3h 20m | 4 | ☐ | ☐ | ☐ | ☐ | ☐ |
| 12 | Two Generals and Byzantine problems | 20m | 1h 40m | 2 | ☐ | ☐ | ☐ | ☐ | ☐ |
| 13 | Consistency models | 2h 7m | 7h 30m | 9 | ☐ | ☐ | ☐ | ☐ | ☐ |

| Friday | Design from a blank page | Score | Day 3 | Day 14 | Day 30 | Day 90 |
|---|---|---|---|---|---|---|
| 9 | News feed, then the news aggregator version | __ | – | – | – | – |
| 10 | *Metrics monitoring* | __ | ☐ | ☐ | ☐ | ☐ |
| 11 | *Payment system and ledger* | __ | ☐ | ☐ | ☐ | ☐ |
| 12 | Chat | __ | – | – | – | – |

**Catch-up week:** Timeouts, retries and circuit breakers, plus mock 3 on Friday ☐

### Cycle 4: Distributed transactions and streaming (6 Jul – 23 Aug)

| # | Lesson | Video | Total time | Sessions | Done + 1st revision | Day 3 | Day 14 | Day 30 | Day 90 |
|---|---|---|---|---|---|---|---|---|---|
| 14 | Chat † | about 1h | 3h 20m | 4 | ☐ | ☐ | ☐ | ☐ | ☐ |
| 15 | Distributed transactions and two-phase commit | 1h 20m | 5h | 6 | ☐ | ☐ | ☐ | ☐ | ☐ |
| 16 | Saga and CQRS | 1h 34m | 5h 50m | 7 | ☐ | ☐ | ☐ | ☐ | ☐ |
| 17 | Ad click platform † | about 1h 40m | 5h 50m | 7 | ☐ | ☐ | ☐ | ☐ | ☐ |

| Friday | Design from a blank page | Score | Day 3 | Day 14 | Day 30 | Day 90 |
|---|---|---|---|---|---|---|
| 13 | *Autocomplete* | __ | ☐ | ☐ | ☐ | ☐ |
| 14 | Ad click aggregator | __ | – | – | – | – |
| 15 | *Food delivery* | __ | ☐ | ☐ | ☐ | ☐ |
| 16 | Top-K | __ | – | – | – | – |

**Catch-up week:** Sagas and stream processing, plus mock 4 on Friday ☐

### Cycle 5: Matching, scheduling and search (24 Aug – 3 Nov)

| # | Lesson | Video | Total time | Sessions | Done + 1st revision | Day 3 | Day 14 | Day 30 | Day 90 |
|---|---|---|---|---|---|---|---|---|---|
| 18 | Top-K / heavy hitters † | 1h 6m | 4h 10m | 5 | ☐ | ☐ | ☐ | ☐ | ☐ |
| 19 | Elasticsearch | 56m | 3h 20m | 4 | ☐ | ☐ | ☐ | ☐ | ☐ |
| 20 | Uber † | about 1h 20m | 5h | 6 | ☐ | ☐ | ☐ | ☐ | ☐ |
| 21 | Job scheduler † | about 40m | 2h 30m | 3 | ☐ | ☐ | ☐ | ☐ | ☐ |
| 22 | Consensus basics | 33m | 2h 30m | 3 | ☐ | ☐ | ☐ | ☐ | ☐ |
| 23 | LeetCode (in the Kafka section) † | 1h 6m | 4h 10m | 5 | ☐ | ☐ | ☐ | ☐ | ☐ |

| Friday | Design from a blank page | Score | Day 3 | Day 14 | Day 30 | Day 90 |
|---|---|---|---|---|---|---|
| 17 | Uber, then the driver heatmap version | __ | – | – | – | – |
| 18 | Job scheduler | __ | – | – | – | – |
| 19 | LeetCode / online judge | __ | – | – | – | – |
| 20 | Web crawler | __ | – | – | – | – |

**Catch-up week:** Your weakest area so far, plus mock 5 on Friday ☐

### Cycle 6: Storage and media (4 Nov – 14 Dec)

| # | Lesson | Video | Total time | Sessions | Done + 1st revision | Day 3 | Day 14 | Day 30 | Day 90 |
|---|---|---|---|---|---|---|---|---|---|
| 24 | Web crawler † | about 1h | 3h 20m | 4 | ☐ | ☐ | ☐ | ☐ | ☐ |
| 25 | Raft | 1h 1m | 4h 10m | 5 | ☐ | ☐ | ☐ | ☐ | ☐ |
| 26 | Dropbox † | about 1h | 3h 20m | 4 | ☐ | ☐ | ☐ | ☐ | ☐ |
| 27 | Video streaming † | 1h 24m | 5h | 6 | ☐ | ☐ | ☐ | ☐ | ☐ |
| 28 | Google Search † | 56m | 3h 20m | 4 | ☐ | ☐ | ☐ | ☐ | ☐ |

| Friday | Design from a blank page | Score | Day 3 | Day 14 | Day 30 | Day 90 |
|---|---|---|---|---|---|---|
| 21 | Dropbox, then the Google Photos version | __ | – | – | – | – |
| 22 | Video streaming | __ | – | – | – | – |
| 23 | Google Search | __ | – | – | – | – |
| 24 | Online auction | __ | – | – | – | – |

**Catch-up week:** Anything left in the Parking Lot, plus mock 6 on Friday ☐

### Cycle 7: Patterns, notifications and auctions (15 Dec – 25 Jan 2028)

Added on 27 December 2026, after checking the plan against the full course. It has no catch-up week. If time is short, skip it and start applying.

| # | Lesson | Video | Total time | Sessions | Done + 1st revision | Day 3 | Day 14 | Day 30 | Day 90 |
|---|---|---|---|---|---|---|---|---|---|
| 29 | Design patterns for scalable systems | about 1h 40m | 5h 50m | 7 | ☐ | ☐ | ☐ | ☐ | ☐ |
| 30 | Notification service † | 1h 55m | 6h 40m | 8 | ☐ | ☐ | ☐ | ☐ | ☐ |
| 31 | Online auction † | 2h 10m | 7h 30m | 9 | ☐ | ☐ | ☐ | ☐ | ☐ |

| Friday | Design from a blank page | Score | Day 3 | Day 14 | Day 30 | Day 90 |
|---|---|---|---|---|---|---|
| 25 | Notification service | __ | – | – | – | – |
| 26 | Online auction again: see the improvement | __ | – | – | – | – |

Use the other two Fridays to redo your lowest-scoring designs.

### Revision and mocks: the four weeks after cycle 7

| Day | System design time |
|---|---|
| Monday, Wednesday | Redraw three designs from memory, 25–30 minutes each |
| Tuesday, Thursday | Full mock, then feedback |
| Friday | Your most common weak area; one behavioral story and your main project aloud |

## 6. Revision

- **How:** redraw or explain from memory for 15 minutes, then check your notes for 5. Tick it only if you could do it without notes.
- **If it falls on a weekend:** move it to Monday.
- **If you forgot most of it:** go through it again and repeat that revision 3 days later.
- **If you miss some:** do the oldest one next. Never do two days' worth in one day.
- **One set of boxes per design:** designs with a course lesson are revised on their lesson line, by redrawing the design. A dash in the Friday list means exactly that. Designs without a lesson have their boxes in the Friday list.
- **Also revise:** caching, and timeouts and retries, from the catch-up weeks.

## 7. Companies and what they ask

Average yearly pay in India from Levels.fyi, read 26 December 2026. It's self-reported and includes stock, so treat it as a guide, not a promise. "Reports" means submissions in the last 12 months.

### High-paying startups and newer tech companies

| Company | Level to target | Average | Reports |
|---|---|---|---|
| Databricks | L5 Senior (L4: ₹99 L) | ₹1.84 Cr | 4 (few) |
| Stripe | L3 (L2: ₹99 L) | ₹1.52 Cr | 12 |
| Rubrik | L5 (L4: ₹95 L) | ₹1.49 Cr | 11 |
| Rippling | L7 Senior (L6: ₹66 L) | ₹1.20 Cr | 18 |
| Coinbase | IC5 Senior (IC4: ₹73 L) | ₹1.13 Cr | not noted |
| Confluent | L4 Senior II (L3 Senior I: ₹75 L) | ₹1.11 Cr | 9 |
| CRED | L5 | ₹86 L | 4 (few) |
| PhonePe | Senior | ₹75 L | 38 |
| Meesho | SDE III | ₹74 L | 7 |
| Swiggy | SDE III | ₹71 L | 11 |

### Large companies

| Company | Level to target | Average | Reports |
|---|---|---|---|
| Amazon | SDE III (SDE II: ₹63 L) | ₹1.36 Cr | 93 |
| Uber | Senior 5a (SE II: ₹67 L) | ₹1.24 Cr | 58 |
| Google | L5 (L4: ₹74 L) | ₹1.14 Cr | not noted |
| Meta | E5 | ₹1.12 Cr | 4 (few) |
| Apple | ICT4 | ₹1.10 Cr | 29 |
| Atlassian | P50 (P40: ₹68 L) | ₹1.06 Cr | 77 |
| LinkedIn | Senior | ₹1.04 Cr | 51 |
| Nvidia | IC4 (IC3 Senior: ₹63 L) | ₹96 L | 17 |
| Intuit | Senior | ₹82 L | 52 |
| Microsoft | 63 (64: ₹1.02 Cr) | ₹78 L | 110 |
| Salesforce | Senior MTS | ₹77 L | 138 |
| Adobe | P40 | ₹74 L | 36 |

**Senior level averages below your target:** Flipkart SDE 3 (₹56 L), Walmart Senior (₹51 L), Razorpay Senior (₹40 L). Snowflake shows ₹39 L for Senior but has no reports in the last 12 months, so ask a recruiter.

### Order to apply

1. **First month of applying:** Swiggy, Meesho, PhonePe, Adobe, Salesforce, Intuit
2. **From the second month:** Microsoft, Atlassian, LinkedIn, Uber, Amazon, Confluent, Coinbase, Rippling
3. **When mocks reach 4:** Google, Stripe, Databricks, Rubrik, Apple, Meta

Check who is hiring in India a month before you start. Openings change quickly.

### Which company asks what

Taken from company question lists and candidate reports. Most reports cover all regions and several levels, and I could see only the free part.

| Design | Seen at |
|---|---|
| Game leaderboard | Meta (131 reports) |
| News feed / news aggregator | Rippling (118), Meta, Google |
| Book seller / price comparison | Databricks (109) |
| Uber / driver heatmap | Uber (44), Google, Meta |
| Web crawler | Atlassian (41), Walmart, Google, Meta |
| Food delivery | Meta (39) |
| Payment system and ledger | Stripe (30) |
| Metrics monitoring | LinkedIn (29), Google |
| Rate limiter | Apple (8), Microsoft |
| Ticket and hotel booking | Google, Amazon, Meta |
| Top-K | Meta, Google, Microsoft |
| Ad click aggregator | Meta; ad server at Amazon |
| Key-value store / cache | Google, Microsoft |
| Chat | Google, Microsoft, Meta |
| URL shortener | Google, Amazon, Salesforce |
| Dropbox / Google Photos | Google, Meta, Snowflake (3) |
| Job scheduler | PhonePe, Google |
| LeetCode | Meta |
| Autocomplete | Google, Meta |
| Video streaming | Google, Meta |
| Online auction | Meta, Adobe |
| Google Search | Google |

| Coding question | Seen at |
|---|---|
| Bank account system (LeetCode 2043) | Coinbase |
| Matching payments to invoices | Stripe |
| Delivery cost tracker, AI-assisted | Rippling (14 reports) |
| LFU cache | Salesforce |
| Rate limiter in code | Microsoft, Adobe |

I found no reported questions for Swiggy or CRED, and I didn't check Meesho, Rubrik, Confluent, Intuit or Nvidia.

## 8. Seeing your growth

Score every Friday design from 1 to 5 on four areas. **Your score is the lowest one.**

| Area | 3 means | 4 means |
|---|---|---|
| Scoping | Top 3 features and clear targets | You also explain what you left out |
| Working design | Finished in 25–30 minutes | Finished in 20–25 minutes |
| Depth | Two deep dives when prompted | You choose them and raise failures yourself |
| Communication | Clear with some questions | Easy to follow without asking |

Once per cycle, on the catch-up Friday, write down three numbers. If you redo a design later and score higher, count the new score.

| End of cycle | Designs tried | Designs at 3 or more | Mock score to aim for |
|---|---|---|---|
| 1 | 3 | 1 | Any: this is your baseline |
| 2 | 7 | 3 | 2 |
| 3 | 11 | 6 | 2–3 |
| 4 | 15 | 9 | 3 |
| 5 | 19 | 13 | 3 |
| 6 | 23 | 16 | 3–4 |
| 7 | 24 | 17 | No mock this cycle |
| Ready to apply | 24 | 20 | 4 in the last three mocks |

These targets are my own judgment, not official company bars. Low first scores are normal, because you try each design before its lesson.

## 9. After the offer, or if you're ahead

Nothing here is needed to start applying. These are the other 23 high-level design sections of the course. In the app they're in the closed **Extra lessons** list, and you can tick and revise them like any other line.

| Group | Course sections |
|---|---|
| Basics | 30 System design terminologies, 31 DBMS basics, 33 REST API basics |
| More designs | 68 Google Docs, 73 Stock exchange, 82 Stock broker, 85 Google Meet, 52 Tinder, 53 Yelp, 78 DB design practice |
| Database internals | 77 Change data capture, 69 Cassandra, 54 LSM trees, 72 Time-series databases |
| Advanced distributed systems | 55 Lamport clocks, 56 Vector clocks and CRDTs, 57 Google Spanner, 60 Paxos, 61 ZippyDB |
| Cloud and big data | 36 AWS part 1, 37 AWS part 2, 80 DynamoDB, Redshift, Kinesis and Glue, 79 Hadoop and data lakes |

With section 5, this covers all 56 high-level design sections of the course (30–85), checked against the live syllabus on 27 December 2026. The course also has four optional sections that aren't in this plan: networking, FastAPI, Redis features and infra scripts.

### Low-level design, set aside for now

Some of your target companies do ask it: Amazon (sometimes an object-oriented design round), Uber, Microsoft, Salesforce and Databricks all have reported questions. A good time to pick it up is the revision month before you apply. Start with parking lot, LRU/LFU cache, movie or flight booking, meeting room scheduler and Amazon Lockers.

## 10. The System Design Primer

[The primer](https://github.com/donnemartin/system-design-primer) is a free GitHub guide. I read all of its topics, its eight worked answers, its object-oriented exercises and its flash card titles on 27 December 2026.

**It supports the course and doesn't replace it.** It's good for short summaries, trade-offs and a clear way to structure an answer. It's thin on what senior interviews go deep on: Kafka, isolation levels, idempotency, consensus, stream processing, location search and rate limiting. The course covers those.

**Its time is counted.** The times below are only for reading. Understanding it, taking notes and trying it yourself takes about five times as long, and that is already in the lecture's sessions. In the app it shows on that lecture, with a tick. A tick gives no XP and starts no revision, because the lecture already has its own.

### Read with the lecture

| Lecture | Read | Time |
|---|---|---|
| 1. Estimation and scalability | The four-step approach, latency numbers, performance vs scalability, scaling from one server to millions of users | 22m |
| 2. Load balancers | Load balancer, reverse proxy, DNS, CDN, availability patterns | 13m |
| 3. URL shortener | HTTP, TCP/UDP, RPC and REST; Snowflake unique IDs | 13m |
| 4. Rate limiter | Security basics; Stripe's rate limiter article | 8m |
| 5. Databases, part 1 | Replication, federation, sharding, denormalization | 8m |
| Catch-up week 1: Caching | Cache | 6m |
| 6. Key-value store | Consistent hashing article | 10m |
| 7. Databases, part 2 | NoSQL, and SQL or NoSQL | 5m |
| 10. Kafka | Queues and back pressure | 3m |
| 13. Consistency models | CAP and consistency patterns | 4m |
| 29. Design patterns | Microservices and service discovery | 2m |

DNS, CDN and REST vs RPC are the main gaps it fills. Going by the lecture titles, none of them has its own lecture in your seven cycles.

### Compare after your Friday design

Score your own attempt first. In the app, the answer opens once you have.

| Friday design | Primer answer | Time |
|---|---|---|
| URL shortener | Pastebin / Bit.ly | 8m |
| Key-value store | Key-value cache for search queries | 6m |
| News feed | Twitter timeline and search | 10m |
| Top-K | Amazon sales rank | 6m |
| Web crawler | Web crawler | 9m |

### Optional

- Social network data structures, Mint.com (only the queue and the monthly totals), the Dynamo paper, the Twitter timelines talk
- In the revision month: one or two posts from the engineering blog of each company you apply to
- When you start low-level design: its parking lot and LRU cache

### Skip

- The flash cards: your revisions do the same job
- The Harvard video and the four scalability articles: the course covers them
- SQL tuning details, the long list of extra questions, and the research papers
- Call center, deck of cards, hash map and chat classes

### Where it's outdated or wrong

- **"Pick two of three" for CAP:** the choice between consistency and availability is only during a network partition. Also learn PACELC.
- **400 writes a second is too much for one SQL server:** one can usually take thousands. Don't shard that early.
- **Master-slave:** say leader-follower.
- **Daily or hourly MapReduce for counts:** interviewers now expect stream processing for anything close to real time.
- **NoSQL has no ACID:** many NoSQL databases now support transactions.
- **Web crawler:** its duplicate-link code drops every link that appears twice instead of keeping one copy.
- **Mint.com:** it stores a hash of the bank password, which can't be used to sign in to the bank.

## 11. Sources

- Pay: Levels.fyi India pages, for example [Coinbase](https://www.levels.fyi/companies/coinbase/salaries/software-engineer/locations/india), [Stripe](https://www.levels.fyi/companies/stripe/salaries/software-engineer/locations/india), [Rippling](https://www.levels.fyi/companies/rippling/salaries/software-engineer/locations/india), [Google](https://www.levels.fyi/companies/google/salaries/software-engineer/locations/india)
- Reported questions: [Hello Interview](https://www.hellointerview.com/community/questions) (free part only), [IGotAnOffer](https://igotanoffer.com/blogs/tech/system-design-interviews), [IGotAnOffer Google](https://igotanoffer.com/blogs/tech/google-system-design-interview)
- Interview formats: [Meta E5](https://www.hellointerview.com/guides/meta/e5), [Google L5](https://www.hellointerview.com/guides/google/l5), [Amazon L6](https://www.hellointerview.com/guides/amazon/l6), [Microsoft senior](https://www.hellointerview.com/guides/microsoft/senior)
