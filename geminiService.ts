import { GoogleGenAI, Type } from "@google/genai";

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

export interface InterviewConfig {
  jobRole: string;
  experienceLevel: string;
  sector: string;
  skills: string;
}

export interface Question {
  id: string;
  text: string;
  category: string;
}

export interface Feedback {
  score: number;
  strengths: string[];
  weaknesses: string[];
  suggestions: string[];
  overallFeedback: string;
  skillScores: {
    technical: number;
    communication: number;
    problemSolving: number;
    relevance: number;
    confidence: number;
  };
}

export async function generateQuestions(config: InterviewConfig): Promise<Question[]> {
  const prompt = `Generate 5 realistic mock interview questions for the following role:
    Job Role: ${config.jobRole}
    Experience Level: ${config.experienceLevel}
    Sector: ${config.sector}
    Skills: ${config.skills}
    
    Return the result as a JSON array of objects with 'id', 'text', and 'category' fields.`;

  const response = await ai.models.generateContent({
    model: "gemini-3-flash-preview",
    contents: prompt,
    config: {
      responseMimeType: "application/json",
      responseSchema: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            id: { type: Type.STRING },
            text: { type: Type.STRING },
            category: { type: Type.STRING },
          },
          required: ["id", "text", "category"],
        },
      },
    },
  });

  try {
    return JSON.parse(response.text || "[]");
  } catch (error) {
    console.error("Failed to parse questions:", error);
    return [];
  }
}

export async function evaluateAnswer(
  question: string,
  answer: string,
  config: InterviewConfig
): Promise<Feedback> {
  const prompt = `Evaluate the following interview answer using advanced AI analysis:
    Question: ${question}
    Answer: ${answer}
    Job Context: ${config.jobRole} (${config.experienceLevel})
    
    Provide a deep learning-based evaluation including:
    1. A score (0-100)
    2. Strengths and weaknesses
    3. Actionable suggestions
    4. Overall feedback
    5. Detailed skill scores (0-100) for: Technical Knowledge, Communication, Problem Solving, Relevance, and Confidence.
    
    Return the result as a JSON object.`;

  const response = await ai.models.generateContent({
    model: "gemini-3-flash-preview",
    contents: prompt,
    config: {
      responseMimeType: "application/json",
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          score: { type: Type.NUMBER },
          strengths: { type: Type.ARRAY, items: { type: Type.STRING } },
          weaknesses: { type: Type.ARRAY, items: { type: Type.STRING } },
          suggestions: { type: Type.ARRAY, items: { type: Type.STRING } },
          overallFeedback: { type: Type.STRING },
          skillScores: {
            type: Type.OBJECT,
            properties: {
              technical: { type: Type.NUMBER },
              communication: { type: Type.NUMBER },
              problemSolving: { type: Type.NUMBER },
              relevance: { type: Type.NUMBER },
              confidence: { type: Type.NUMBER },
            },
            required: ["technical", "communication", "problemSolving", "relevance", "confidence"],
          },
        },
        required: ["score", "strengths", "weaknesses", "suggestions", "overallFeedback", "skillScores"],
      },
    },
  });

  try {
    return JSON.parse(response.text || "{}");
  } catch (error) {
    console.error("Failed to parse feedback:", error);
    return {
      score: 0,
      strengths: [],
      weaknesses: [],
      suggestions: [],
      overallFeedback: "Failed to evaluate answer.",
      skillScores: {
        technical: 0,
        communication: 0,
        problemSolving: 0,
        relevance: 0,
        confidence: 0,
      },
    };
  }
}
