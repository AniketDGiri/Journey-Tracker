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

"Usual days" is how many 20-minute days a line takes when it's completely new. It's a guide, not a deadline.

## 2. Your day

### System design: 1.5 hours

| | Monday – Thursday | Friday |
|---|---|---|
| First | 20 min: revise something you've already ticked | 45 min: design one system on a blank page |
| Then | 20 min: the current line | 15 min: score it and list your gaps |
| Then | 10 min: notes | 20 min: the current line |
| Last | **40 min: understand it deeply** | 10 min: notes |

Stop the lesson at 20 minutes, even in the middle. Continue from there tomorrow.

Use the 40 minutes for YouTube, an AI tool, a diagram, or explaining the topic aloud. If the topic was easy, work on last Friday's gaps or carry on with the current line.

In the first few days there's nothing to revise yet. Use that time for the current line.

### DSA: 1.5 hours

- 30 minutes: revise earlier problems
- 60 minutes: one new problem
- From May, twice a month, swap the new problem for an AI-assisted coding exercise: fix a bug and add a feature in code you don't know

### Catch-up week (every fifth week)

| Monday – Thursday | Friday |
|---|---|
| 40 min revision, 50 min on topics you haven't fully understood | 60 min mock, ideally with another person, then 30 min on feedback |

Also write two behavioral stories from your own work in each catch-up week.

## 3. When a topic takes longer

This will happen often, and the plan expects it. Many videos only give an overview.

1. **Same week:** use the 40-minute slots. That's more than 2.5 hours a week.
2. **Still unclear by Friday:** write the exact question in your Parking Lot, leave the line unticked, and carry on.
3. **Catch-up week:** come back to it, then tick it.
4. **Still unclear after that:** drop one item from this list, in order: online auction, Google Search, Raft. Your dates stay the same.

Topics likely to need extra time: isolation levels, sharding, Kafka delivery guarantees, consistency models, sagas and Raft.

## 4. The year

| Latest dates | Focus |
|---|---|
| 28 Dec – 25 Jul | Six 5-week cycles: 4 weeks of learning, then 1 catch-up week |
| 26 Jul – 22 Aug | No new topics. Revision, two mocks a week, resume, referrals |
| 23 Aug – 31 Oct | Apply and interview, keeping one mock a week |
| Nov – Dec | Spare time for a second round and offers |

These dates allow the full time for every line, as if all of it were new. Because you've already seen about half the course, you could finish up to about five weeks earlier and apply from mid-July.

If you fall five weeks behind instead, you start applying on 27 September, still inside 2027.

**Notice period:** to have *joined* by 31 December with a 90-day notice period, you need to accept an offer by about the end of September. That needs the earlier, mid-July start.

## 5. The checklist

† Try this design on a blank page before its lesson. At the usual pace, the Friday list already puts it first. If you get ahead, use that day's session for the attempt.

*Italic* designs have no dedicated lesson that I could find in the course. Learn them from other resources after you try them.

### Cycle 1: Foundations (28 Dec – 31 Jan)

| # | Lesson | Usual days | Done + 1st revision | Day 3 | Day 14 | Day 30 | Day 90 |
|---|---|---|---|---|---|---|---|
| 1 | Estimation and scalability | 4 | ☐ | ☐ | ☐ | ☐ | ☐ |
| 2 | Load balancers | 3 | ☐ | ☐ | ☐ | ☐ | ☐ |
| 3 | URL shortener † | 3 | ☐ | ☐ | ☐ | ☐ | ☐ |
| 4 | Rate limiter † | 5 | ☐ | ☐ | ☐ | ☐ | ☐ |
| 5 | Databases for scale, part 1 | 5 | ☐ | ☐ | ☐ | ☐ | ☐ |

| Friday | Design from a blank page | Score | Day 3 | Day 14 | Day 30 | Day 90 |
|---|---|---|---|---|---|---|
| 1 | URL shortener: your starting score | __ | – | – | – | – |
| 2 | Rate limiter | __ | – | – | – | – |
| 3 | URL shortener again: see the improvement | __ | – | – | – | – |
| 4 | Key-value store | __ | – | – | – | – |

**Catch-up week:** Caching strategies, plus mock 1 on Friday ☐

### Cycle 2: Data and bookings (1 Feb – 7 Mar)

| # | Lesson | Usual days | Done + 1st revision | Day 3 | Day 14 | Day 30 | Day 90 |
|---|---|---|---|---|---|---|---|
| 6 | Key-value store † | 3 | ☐ | ☐ | ☐ | ☐ | ☐ |
| 7 | Databases for scale, part 2 | 6 | ☐ | ☐ | ☐ | ☐ | ☐ |
| 8 | Transactions and isolation levels | 8 | ☐ | ☐ | ☐ | ☐ | ☐ |
| 9 | Hotel booking † | 3 | ☐ | ☐ | ☐ | ☐ | ☐ |

| Friday | Design from a blank page | Score | Day 3 | Day 14 | Day 30 | Day 90 |
|---|---|---|---|---|---|---|
| 5 | *Game leaderboard* | __ | ☐ | ☐ | ☐ | ☐ |
| 6 | *Book seller / price comparison* | __ | ☐ | ☐ | ☐ | ☐ |
| 7 | Hotel booking | __ | – | – | – | – |
| 8 | *Ticket booking* | __ | ☐ | ☐ | ☐ | ☐ |

**Catch-up week:** Isolation levels and locking, plus mock 2 on Friday ☐

### Cycle 3: Messaging and consistency (8 Mar – 11 Apr)

| # | Lesson | Usual days | Done + 1st revision | Day 3 | Day 14 | Day 30 | Day 90 |
|---|---|---|---|---|---|---|---|
| 10 | Kafka and async systems | 9 | ☐ | ☐ | ☐ | ☐ | ☐ |
| 11 | News feed † | 3 | ☐ | ☐ | ☐ | ☐ | ☐ |
| 12 | Consistency models | 7 | ☐ | ☐ | ☐ | ☐ | ☐ |

| Friday | Design from a blank page | Score | Day 3 | Day 14 | Day 30 | Day 90 |
|---|---|---|---|---|---|---|
| 9 | News feed, then the news aggregator version | __ | – | – | – | – |
| 10 | *Metrics monitoring* | __ | ☐ | ☐ | ☐ | ☐ |
| 11 | *Payment system and ledger* | __ | ☐ | ☐ | ☐ | ☐ |
| 12 | Chat | __ | – | – | – | – |

**Catch-up week:** Timeouts, retries and circuit breakers, plus mock 3 on Friday ☐

### Cycle 4: Distributed transactions and streaming (12 Apr – 16 May)

| # | Lesson | Usual days | Done + 1st revision | Day 3 | Day 14 | Day 30 | Day 90 |
|---|---|---|---|---|---|---|---|
| 13 | Chat † | 3 | ☐ | ☐ | ☐ | ☐ | ☐ |
| 14 | Distributed transactions and two-phase commit | 5 | ☐ | ☐ | ☐ | ☐ | ☐ |
| 15 | Saga and CQRS | 5 | ☐ | ☐ | ☐ | ☐ | ☐ |
| 16 | Ad click platform † | 5 | ☐ | ☐ | ☐ | ☐ | ☐ |

| Friday | Design from a blank page | Score | Day 3 | Day 14 | Day 30 | Day 90 |
|---|---|---|---|---|---|---|
| 13 | *Autocomplete* | __ | ☐ | ☐ | ☐ | ☐ |
| 14 | Ad click aggregator | __ | – | – | – | – |
| 15 | *Food delivery* | __ | ☐ | ☐ | ☐ | ☐ |
| 16 | Top-K | __ | – | – | – | – |

**Catch-up week:** Sagas and stream processing, plus mock 4 on Friday ☐

### Cycle 5: Matching, scheduling and search (17 May – 20 Jun)

| # | Lesson | Usual days | Done + 1st revision | Day 3 | Day 14 | Day 30 | Day 90 |
|---|---|---|---|---|---|---|---|
| 17 | Top-K / heavy hitters † | 4 | ☐ | ☐ | ☐ | ☐ | ☐ |
| 18 | Elasticsearch | 3 | ☐ | ☐ | ☐ | ☐ | ☐ |
| 19 | Uber † | 4 | ☐ | ☐ | ☐ | ☐ | ☐ |
| 20 | Job scheduler † | 2 | ☐ | ☐ | ☐ | ☐ | ☐ |
| 21 | Consensus basics | 2 | ☐ | ☐ | ☐ | ☐ | ☐ |
| 22 | LeetCode (in the Kafka section) † | 4 | ☐ | ☐ | ☐ | ☐ | ☐ |

| Friday | Design from a blank page | Score | Day 3 | Day 14 | Day 30 | Day 90 |
|---|---|---|---|---|---|---|
| 17 | Uber, then the driver heatmap version | __ | – | – | – | – |
| 18 | Job scheduler | __ | – | – | – | – |
| 19 | LeetCode / online judge | __ | – | – | – | – |
| 20 | Web crawler | __ | – | – | – | – |

**Catch-up week:** Your weakest area so far, plus mock 5 on Friday ☐

### Cycle 6: Storage and media (21 Jun – 25 Jul)

| # | Lesson | Usual days | Done + 1st revision | Day 3 | Day 14 | Day 30 | Day 90 |
|---|---|---|---|---|---|---|---|
| 23 | Web crawler † | 3 | ☐ | ☐ | ☐ | ☐ | ☐ |
| 24 | Raft | 4 | ☐ | ☐ | ☐ | ☐ | ☐ |
| 25 | Dropbox † | 3 | ☐ | ☐ | ☐ | ☐ | ☐ |
| 26 | Video streaming † | 5 | ☐ | ☐ | ☐ | ☐ | ☐ |
| 27 | Google Search † | 3 | ☐ | ☐ | ☐ | ☐ | ☐ |

| Friday | Design from a blank page | Score | Day 3 | Day 14 | Day 30 | Day 90 |
|---|---|---|---|---|---|---|
| 21 | Dropbox, then the Google Photos version | __ | – | – | – | – |
| 22 | Video streaming | __ | – | – | – | – |
| 23 | Google Search | __ | – | – | – | – |
| 24 | Online auction | __ | ☐ | ☐ | ☐ | ☐ |

**Catch-up week:** Anything left in the Parking Lot, plus mock 6 on Friday ☐

### Revision and mocks: the four weeks after cycle 6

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
| Ready to apply | 23 | 19 | 4 in the last three mocks |

These targets are my own judgment, not official company bars. Low first scores are normal, because you try each design before its lesson.

## 9. After the offer, or if you're ahead

Nothing here is needed to start applying. Pick from the top.

1. Google Docs, notification service (Snowflake asks a webhook system, which is close)
2. Change data capture, Cassandra, LSM trees, time-series databases
3. DBMS basics, REST APIs, system design terminologies: only the parts you're rusty on
4. DB design practice, Tinder, Yelp, Google Meet, stock broker and exchange
5. Networking, AWS, Hadoop, FastAPI
6. Vector clocks, Spanner, Paxos, ZippyDB

### Low-level design, set aside for now

Some of your target companies do ask it: Amazon (sometimes an object-oriented design round), Uber, Microsoft, Salesforce and Databricks all have reported questions. A good time to pick it up is the revision month before you apply. Start with parking lot, LRU/LFU cache, movie or flight booking, meeting room scheduler and Amazon Lockers.

## 10. Sources

- Pay: Levels.fyi India pages, for example [Coinbase](https://www.levels.fyi/companies/coinbase/salaries/software-engineer/locations/india), [Stripe](https://www.levels.fyi/companies/stripe/salaries/software-engineer/locations/india), [Rippling](https://www.levels.fyi/companies/rippling/salaries/software-engineer/locations/india), [Google](https://www.levels.fyi/companies/google/salaries/software-engineer/locations/india)
- Reported questions: [Hello Interview](https://www.hellointerview.com/community/questions) (free part only), [IGotAnOffer](https://igotanoffer.com/blogs/tech/system-design-interviews), [IGotAnOffer Google](https://igotanoffer.com/blogs/tech/google-system-design-interview)
- Interview formats: [Meta E5](https://www.hellointerview.com/guides/meta/e5), [Google L5](https://www.hellointerview.com/guides/google/l5), [Amazon L6](https://www.hellointerview.com/guides/amazon/l6), [Microsoft senior](https://www.hellointerview.com/guides/microsoft/senior)
