# Summarize a YouTube video with checked time links (n8n template)

Paste a YouTube link into a form and get a short summary with up to 8 key points. Each point links to its moment in the video. Every result is also saved as a row in an n8n data table.

![The whole workflow](workflow.png)

## How it works

1. A form asks for the video link and the language of the summary (English if left empty).
2. The [ScrapingRabbit node](https://www.npmjs.com/package/n8n-nodes-scrapingrabbit) reads the captions of the video, with the start time of each line.
3. The transcript is split into up to 8 parts. Your chat model summarizes each part and gives a quote from the transcript for every key point.
4. Code looks up each quote in the transcript and takes the time from that line. The model never writes a time. A point whose quote cannot be found is left out, and the page says so.
5. The summary is saved to the data table "YouTube summaries with time links" and shown on the page.

If there is no summary, the page says why, for example because the video has no captions or the link is not a YouTube link.

## What you need

- A self-hosted n8n where you can install community nodes.
- The community node `n8n-nodes-scrapingrabbit`, version 0.4.1: [how to install community nodes](https://docs.n8n.io/integrations/community-nodes/installation-and-management).
- A [ScrapingRabbit API key](https://scrapingrabbit.com/integrations/n8n).
- A chat model. The template comes with an OpenAI Chat Model node. You can connect another chat model instead.

## How to import

1. Install the community node.
2. Download `summarize-youtube-video.json` from this folder.
3. In n8n, create a new workflow, open the menu next to its name (three dots) and choose **Import from file**.
4. Add your ScrapingRabbit key as the credential of **Get YouTube transcript**.
5. Add a credential to **Chat model**, or connect another model.
6. Choose an **Authentication** in **Ask for a video link**. Without it, anyone who has the address of the form can spend your credits.
7. Publish the workflow and open the address of the form.

The data table is created on the first run and reused after that.

## What it costs

- One transcript costs 10 ScrapingRabbit credits. A failed transcript call costs nothing.
- Your chat model bills separately. The workflow makes one model call per part, so up to 8 per video, and more if an answer cannot be read and is asked for again.
- If the transcript was read but the model fails, the 10 credits are still used.

## Limits

- The video needs captions. Videos without captions cannot be summarized.
- With the preset values, up to 192,000 characters of transcript are summarized. If a video has more, the result says which part of it was covered. You can change the size and number of parts in **Settings**.
- The code checks that the quote is in the transcript and where it is said. It does not check the sentence the model writes about it, so read important points in the video itself.
- Captions made automatically can have wrong names and numbers. The page tells you when that is the case.
- The same video sent twice gives two rows.

## Tested with

n8n 2.50.18, `n8n-nodes-scrapingrabbit` 0.4.1 and a small local model (Qwen3 4B), with videos from 14 minutes to almost 2 hours. This small model quotes well, but it sometimes picks minor details as key points, and in one test a sentence said the opposite of its quote. The preset OpenAI model, n8n Cloud and n8n 3 were not tested.
