import { GoogleGenAI } from "@google/genai";
import * as fs from "fs";
import { Queue, Worker } from "bullmq";
import express from "express";
import { nanoid } from "nanoid";

const myQueue = new Queue("queue", {
	connection: {
		host: "localhost",
		port: 6379,
	},
});
const app = express();
app.use(express.json());

const API_KEY = process.env.GEMINI_API_KEY;

async function generateImage(_prompt: string | null) {
	const ai = new GoogleGenAI({
		apiKey: API_KEY!,
	});

	const prompt =
		_prompt ??
		"Create a modern, minimalist logo for a coffee shop called 'The Daily Grind'. The text should be in a clean, bold, sans-serif font. The design should feature a simple, stylized icon of a a coffee bean seamlessly integrated with the text. The color scheme is black and white.";

	const response = await ai.models.generateContent({
		model: "gemini-2.0-flash-exp-image-generation",
		contents: prompt,
	});
	for (const part of response.candidates?.[0]?.content?.parts || []) {
		if (part.text) {
			console.log(part.text);
		} else if (part.inlineData) {
			const imageData = part.inlineData.data;
			console.log("Image data", imageData);
			const buffer = Buffer.from(imageData || "", "base64");
			fs.writeFileSync("gemini-native-image.png", buffer);
			console.log("Image saved as gemini-native-image.png");
		}
	}
}

const myWorker = new Worker(
	"queue",
	async (job) => {
		const { prompt, model } = job.data;
		console.log("Job is running");
		await generateImage(prompt);
	},
	{
		connection: {
			host: "localhost",
			port: 6379,
		},
		removeOnComplete: { count: 10 },
		removeOnFail: { count: 10 },
    autorun: false
	}
);

app.post("/generate-image", async (req, res) => {
	const { prompt } = req.body;
	if (!prompt) return res.status(400).json({ error: "No prompt" });
	const jobId = nanoid(6);
  console.log("Job creted:: ", jobId)
	await myQueue.add(
		"image_generate",
		{
			prompt,
			model: "gemini-2.0-flash-exp-image-generation",
		},
		{
			jobId,
		}
	);
  setTimeout(() => myWorker.run(), 20000);
	return res.status(202).json({ jobId });
});

app.get("/job/:jobId", async (req, res) => {
	const { jobId } = req.params;

	const job = await myQueue.getJob(jobId);

	if (!job)
		return res.status(400).json({ error: "Job with this id not exist" });

	const status = await job.getState();
	return res.status(200).json({
		status: `Job with Id: ${jobId} have status: ${status}`,
	});
});

app.listen(3003, () => console.log("App running on 3000"));
