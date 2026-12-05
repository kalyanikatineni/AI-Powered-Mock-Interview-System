import { useState, useEffect, useRef } from "react";
import { motion, AnimatePresence } from "motion/react";
import { 
  Mic, MicOff, Video, VideoOff, Play, Pause, 
  ChevronRight, ChevronLeft, RefreshCw, 
  CheckCircle, AlertCircle, History, LayoutDashboard,
  User, Briefcase, GraduationCap, Building2,
  BrainCircuit, Star, Target, MessageSquare, Clock,
  BarChart3, Zap, Brain
} from "lucide-react";
import { 
  Radar, RadarChart, PolarGrid, PolarAngleAxis, 
  PolarRadiusAxis, ResponsiveContainer, Tooltip
} from "recharts";
import { cn } from "./lib/utils";
import { generateQuestions, evaluateAnswer, type InterviewConfig, type Question, type Feedback } from "./services/geminiService";
import ReactMarkdown from "react-markdown";

type View = "welcome" | "setup" | "interview" | "feedback" | "history";

export default function App() {
  const [view, setView] = useState<View>("welcome");
  const [config, setConfig] = useState<InterviewConfig>({
    jobRole: "",
    experienceLevel: "Entry Level",
    sector: "Technology",
    skills: ""
  });
  const [questions, setQuestions] = useState<Question[]>([]);
  const [currentQuestionIndex, setCurrentQuestionIndex] = useState(0);
  const [isRecording, setIsRecording] = useState(false);
  const [transcript, setTranscript] = useState("");
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [feedbacks, setFeedbacks] = useState<Record<string, Feedback>>({});
  const [isEvaluating, setIsEvaluating] = useState(false);
  const [isGenerating, setIsGenerating] = useState(false);
  const [videoEnabled, setVideoEnabled] = useState(true);
  const [audioEnabled, setAudioEnabled] = useState(true);
  const videoRef = useRef<HTMLVideoElement>(null);
  const recognitionRef = useRef<any>(null);

  const [audioLevel, setAudioLevel] = useState(0);
  const [totalTime, setTotalTime] = useState(0);
  const [questionTime, setQuestionTime] = useState(0);
  const audioContextRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const animationFrameRef = useRef<number | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const [history, setHistory] = useState<any[]>([]);

  // Load history from localStorage
  useEffect(() => {
    const savedHistory = localStorage.getItem("interview_history");
    if (savedHistory) {
      setHistory(JSON.parse(savedHistory));
    }
  }, []);

  const saveToHistory = (newSession: any) => {
    const updatedHistory = [newSession, ...history];
    setHistory(updatedHistory);
    localStorage.setItem("interview_history", JSON.stringify(updatedHistory));
  };

  // Initialize Speech Recognition
  useEffect(() => {
    if ("webkitSpeechRecognition" in window || "SpeechRecognition" in window) {
      const SpeechRecognition = (window as any).webkitSpeechRecognition || (window as any).SpeechRecognition;
      recognitionRef.current = new SpeechRecognition();
      recognitionRef.current.continuous = true;
      recognitionRef.current.interimResults = true;

      recognitionRef.current.onresult = (event: any) => {
        let interimTranscript = "";
        for (let i = event.resultIndex; i < event.results.length; ++i) {
          if (event.results[i].isFinal) {
            setTranscript(prev => prev + event.results[i][0].transcript + " ");
          } else {
            interimTranscript += event.results[i][0].transcript;
          }
        }
      };

      recognitionRef.current.onstart = () => {
        setIsRecording(true);
      };

      recognitionRef.current.onend = () => {
        setIsRecording(false);
      };
    }
  }, []);

  // Handle Video/Audio Stream
  useEffect(() => {
    if (view === "interview" && videoRef.current) {
      navigator.mediaDevices.getUserMedia({ 
        video: videoEnabled, 
        audio: true 
      })
        .then(stream => {
          streamRef.current = stream;
          if (videoRef.current) {
            videoRef.current.srcObject = stream;
          }

          if (!audioContextRef.current) {
            audioContextRef.current = new (window.AudioContext || (window as any).webkitAudioContext)();
          }
          
          const source = audioContextRef.current.createMediaStreamSource(stream);
          analyserRef.current = audioContextRef.current.createAnalyser();
          analyserRef.current.fftSize = 256;
          source.connect(analyserRef.current);

          const bufferLength = analyserRef.current.frequencyBinCount;
          const dataArray = new Uint8Array(bufferLength);

          const updateLevel = () => {
            if (analyserRef.current) {
              analyserRef.current.getByteFrequencyData(dataArray);
              let sum = 0;
              for (let i = 0; i < bufferLength; i++) {
                sum += dataArray[i];
              }
              const average = sum / bufferLength;
              setAudioLevel(average);
            }
            animationFrameRef.current = requestAnimationFrame(updateLevel);
          };
          updateLevel();

          stream.getAudioTracks().forEach(track => {
            track.enabled = audioEnabled;
          });
        })
        .catch(err => {
          console.error("Error accessing media devices:", err);
          setVideoEnabled(false);
          setAudioEnabled(false);
        });
    } else {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach(track => track.stop());
        streamRef.current = null;
      }
      if (animationFrameRef.current) {
        cancelAnimationFrame(animationFrameRef.current);
      }
    }

    return () => {
      if (animationFrameRef.current) {
        cancelAnimationFrame(animationFrameRef.current);
      }
    };
  }, [view, videoEnabled, audioEnabled]);

  // Sync audioEnabled state with stream tracks when it changes
  useEffect(() => {
    if (streamRef.current) {
      streamRef.current.getAudioTracks().forEach(track => {
        track.enabled = audioEnabled;
      });
    }
  }, [audioEnabled]);

  // Timer Logic
  useEffect(() => {
    let interval: number | null = null;
    if (view === "interview") {
      interval = window.setInterval(() => {
        setTotalTime(prev => prev + 1);
        setQuestionTime(prev => prev + 1);
      }, 1000);
    } else {
      setTotalTime(0);
      setQuestionTime(0);
    }
    return () => {
      if (interval) clearInterval(interval);
    };
  }, [view]);

  // Reset question timer when question index changes
  useEffect(() => {
    setQuestionTime(0);
  }, [currentQuestionIndex]);

  const formatTime = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  };

  const startInterview = async () => {
    setIsGenerating(true);
    try {
      const qs = await generateQuestions(config);
      setQuestions(qs);
      setView("interview");
      setCurrentQuestionIndex(0);
      setAnswers({});
      setFeedbacks({});
    } catch (error) {
      console.error("Error starting interview:", error);
    } finally {
      setIsGenerating(false);
    }
  };

  const toggleRecording = () => {
    if (isRecording) {
      recognitionRef.current?.stop();
      setIsRecording(false);
    } else {
      setTranscript("");
      recognitionRef.current?.start();
      setIsRecording(true);
    }
  };

  const handleNextQuestion = async () => {
    const currentQuestion = questions[currentQuestionIndex];
    setAnswers(prev => ({ ...prev, [currentQuestion.id]: transcript }));
    
    if (currentQuestionIndex < questions.length - 1) {
      setCurrentQuestionIndex(prev => prev + 1);
      setTranscript("");
      if (isRecording) toggleRecording();
    } else {
      setIsEvaluating(true);
      setView("feedback");
      if (isRecording) toggleRecording();
      
      const allAnswers = { ...answers, [currentQuestion.id]: transcript };
      const newFeedbacks: Record<string, Feedback> = {};
      
      let totalScore = 0;
      for (const q of questions) {
        const f = await evaluateAnswer(q.text, allAnswers[q.id] || "", config);
        newFeedbacks[q.id] = f;
        totalScore += f.score;
      }
      
      const avgScore = Math.round(totalScore / questions.length);
      setFeedbacks(newFeedbacks);
      setIsEvaluating(false);

      saveToHistory({
        id: Date.now().toString(),
        date: new Date().toISOString(),
        config,
        questions,
        answers: allAnswers,
        feedbacks: newFeedbacks,
        avgScore
      });
    }
  };

  const getRadarData = (feedback: Feedback) => {
    return [
      { subject: 'Technical', A: feedback.skillScores.technical, fullMark: 100 },
      { subject: 'Communication', A: feedback.skillScores.communication, fullMark: 100 },
      { subject: 'Problem Solving', A: feedback.skillScores.problemSolving, fullMark: 100 },
      { subject: 'Relevance', A: feedback.skillScores.relevance, fullMark: 100 },
      { subject: 'Confidence', A: feedback.skillScores.confidence, fullMark: 100 },
    ];
  };

  return (
    <div className="min-h-screen bg-neutral-50 text-neutral-900 font-sans selection:bg-indigo-100 selection:text-indigo-900">
      <nav className="sticky top-0 z-50 bg-white/80 backdrop-blur-md border-b border-neutral-200 px-6 py-4 flex items-center justify-between">
        <div className="flex items-center gap-2 cursor-pointer" onClick={() => setView("welcome")}>
          <div className="w-10 h-10 bg-indigo-600 rounded-xl flex items-center justify-center shadow-lg shadow-indigo-200">
            <BrainCircuit className="text-white w-6 h-6" />
          </div>
          <span className="text-xl font-bold tracking-tight text-neutral-900">Interview<span className="text-indigo-600">AI</span></span>
        </div>
        <div className="flex items-center gap-4">
          <button 
            onClick={() => setView("history")}
            className="p-2 hover:bg-neutral-100 rounded-full transition-colors text-neutral-600"
          >
            <History className="w-5 h-5" />
          </button>
          <button 
            onClick={() => setView("setup")}
            className="px-4 py-2 bg-indigo-600 text-white rounded-lg font-medium hover:bg-indigo-700 transition-all shadow-md shadow-indigo-100 active:scale-95"
          >
            New Session
          </button>
        </div>
      </nav>

      <main className="max-w-6xl mx-auto px-6 py-12">
        <AnimatePresence mode="wait">
          {view === "welcome" && (
            <motion.div 
              key="welcome"
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -20 }}
              className="text-center max-w-3xl mx-auto"
            >
              <div className="inline-flex items-center gap-2 px-4 py-2 bg-indigo-50 text-indigo-700 rounded-full text-sm font-semibold mb-6">
                <Zap className="w-4 h-4 fill-indigo-700" />
                <span>Deep Learning Interview Analysis</span>
              </div>
              <h1 className="text-5xl md:text-6xl font-extrabold tracking-tight text-neutral-900 mb-6 leading-tight">
                Master Your Next <span className="text-indigo-600">Interview</span> with AI
              </h1>
              <p className="text-xl text-neutral-600 mb-10 leading-relaxed">
                Experience the future of interview preparation. Our advanced machine learning models analyze your responses to provide deep insights and actionable feedback.
              </p>
              <div className="flex flex-col sm:flex-row items-center justify-center gap-4">
                <button 
                  onClick={() => setView("setup")}
                  className="w-full sm:w-auto px-8 py-4 bg-indigo-600 text-white rounded-xl font-bold text-lg hover:bg-indigo-700 transition-all shadow-xl shadow-indigo-200 active:scale-95 flex items-center justify-center gap-2"
                >
                  Get Started <ChevronRight className="w-5 h-5" />
                </button>
                <button 
                  onClick={() => setView("history")}
                  className="w-full sm:w-auto px-8 py-4 bg-white text-neutral-700 border border-neutral-200 rounded-xl font-bold text-lg hover:bg-neutral-50 transition-all active:scale-95 flex items-center justify-center gap-2"
                >
                  View History <History className="w-5 h-5" />
                </button>
              </div>

              <div className="mt-20 grid grid-cols-1 md:grid-cols-3 gap-8 text-left">
                {[
                  { icon: Brain, title: "Neural Evaluation", desc: "Our deep learning models evaluate your answers across multiple dimensions of professional success." },
                  { icon: BarChart3, title: "Skill Mapping", desc: "Visualize your strengths and weaknesses with detailed skill radar charts generated by AI." },
                  { icon: Target, title: "Predictive Insights", desc: "Get data-driven predictions on your interview readiness and potential areas of concern." }
                ].map((feature, i) => (
                  <div key={i} className="p-6 bg-white rounded-2xl border border-neutral-100 shadow-sm">
                    <div className="w-12 h-12 bg-indigo-50 rounded-xl flex items-center justify-center mb-4">
                      <feature.icon className="text-indigo-600 w-6 h-6" />
                    </div>
                    <h3 className="text-lg font-bold mb-2">{feature.title}</h3>
                    <p className="text-neutral-500 leading-relaxed">{feature.desc}</p>
                  </div>
                ))}
              </div>
            </motion.div>
          )}

          {view === "setup" && (
            <motion.div 
              key="setup"
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="max-w-2xl mx-auto bg-white p-8 rounded-3xl border border-neutral-200 shadow-xl"
            >
              <h2 className="text-3xl font-bold mb-8 flex items-center gap-3">
                <LayoutDashboard className="text-indigo-600 w-8 h-8" />
                Configure Your Session
              </h2>
              <div className="space-y-6">
                <div>
                  <label className="block text-sm font-bold text-neutral-700 mb-2 flex items-center gap-2">
                    <Briefcase className="w-4 h-4" /> Job Role
                  </label>
                  <input 
                    type="text"
                    value={config.jobRole}
                    onChange={(e) => setConfig({ ...config, jobRole: e.target.value })}
                    placeholder="e.g. Software Engineer, Product Manager"
                    className="w-full px-4 py-3 bg-neutral-50 border border-neutral-200 rounded-xl focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 transition-all outline-none"
                  />
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  <div>
                    <label className="block text-sm font-bold text-neutral-700 mb-2 flex items-center gap-2">
                      <GraduationCap className="w-4 h-4" /> Experience Level
                    </label>
                    <select 
                      value={config.experienceLevel}
                      onChange={(e) => setConfig({ ...config, experienceLevel: e.target.value })}
                      className="w-full px-4 py-3 bg-neutral-50 border border-neutral-200 rounded-xl focus:ring-2 focus:ring-indigo-500 outline-none"
                    >
                      <option>Entry Level</option>
                      <option>Mid Level</option>
                      <option>Senior Level</option>
                      <option>Executive</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-sm font-bold text-neutral-700 mb-2 flex items-center gap-2">
                      <Building2 className="w-4 h-4" /> Sector
                    </label>
                    <select 
                      value={config.sector}
                      onChange={(e) => setConfig({ ...config, sector: e.target.value })}
                      className="w-full px-4 py-3 bg-neutral-50 border border-neutral-200 rounded-xl focus:ring-2 focus:ring-indigo-500 outline-none"
                    >
                      <option>Technology</option>
                      <option>Finance</option>
                      <option>Healthcare</option>
                      <option>Education</option>
                      <option>Marketing</option>
                    </select>
                  </div>
                </div>
                <div>
                  <label className="block text-sm font-bold text-neutral-700 mb-2 flex items-center gap-2">
                    <Star className="w-4 h-4" /> Key Skills (Optional)
                  </label>
                  <textarea 
                    value={config.skills}
                    onChange={(e) => setConfig({ ...config, skills: e.target.value })}
                    placeholder="e.g. React, Python, Leadership, Problem Solving"
                    className="w-full px-4 py-3 bg-neutral-50 border border-neutral-200 rounded-xl focus:ring-2 focus:ring-indigo-500 outline-none h-24 resize-none"
                  />
                </div>
                <button 
                  onClick={startInterview}
                  disabled={!config.jobRole || isGenerating}
                  className="w-full py-4 bg-indigo-600 text-white rounded-xl font-bold text-lg hover:bg-indigo-700 transition-all disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
                >
                  {isGenerating ? <RefreshCw className="w-5 h-5 animate-spin" /> : <Play className="w-5 h-5" />}
                  {isGenerating ? "Generating Questions..." : "Start Interview"}
                </button>
              </div>
            </motion.div>
          )}

          {view === "interview" && questions.length > 0 && (
            <motion.div 
              key="interview"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="grid grid-cols-1 lg:grid-cols-3 gap-8"
            >
              <div className="lg:col-span-2 space-y-6">
                <div className="bg-white p-8 rounded-3xl border border-neutral-200 shadow-lg">
                  <div className="flex items-center justify-between mb-6">
                    <div className="flex items-center gap-3">
                      <span className="px-3 py-1 bg-indigo-50 text-indigo-700 rounded-full text-xs font-bold uppercase tracking-wider">
                        Question {currentQuestionIndex + 1} of {questions.length}
                      </span>
                      <div className="flex items-center gap-1.5 text-neutral-400 text-xs font-bold uppercase tracking-wider">
                        <Clock className="w-3.5 h-3.5" />
                        {formatTime(questionTime)}
                      </div>
                    </div>
                    <div className="flex items-center gap-4">
                      <div className="text-right hidden sm:block">
                        <div className="text-[10px] font-bold text-neutral-400 uppercase tracking-widest">Total Time</div>
                        <div className="text-sm font-bold text-neutral-600">{formatTime(totalTime)}</div>
                      </div>
                      <span className="text-neutral-400 text-sm font-medium">
                        {questions[currentQuestionIndex].category}
                      </span>
                    </div>
                  </div>
                  <h3 className="text-2xl font-bold text-neutral-900 mb-8 leading-relaxed">
                    {questions[currentQuestionIndex].text}
                  </h3>
                  
                  <div className="relative bg-neutral-900 rounded-2xl overflow-hidden aspect-video mb-8 group">
                    {videoEnabled ? (
                      <video 
                        ref={videoRef} 
                        autoPlay 
                        muted 
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="w-full h-full flex flex-col items-center justify-center text-neutral-500 gap-4">
                        <VideoOff className="w-16 h-16" />
                        <p className="font-medium">Camera is disabled</p>
                      </div>
                    )}
                    <div className="absolute bottom-4 left-4 flex items-center gap-2">
                      <button 
                        onClick={() => setVideoEnabled(!videoEnabled)}
                        className={cn(
                          "p-3 rounded-xl transition-all backdrop-blur-md",
                          videoEnabled ? "bg-white/20 text-white hover:bg-white/30" : "bg-red-500 text-white"
                        )}
                        title={videoEnabled ? "Disable Video" : "Enable Video"}
                      >
                        {videoEnabled ? <Video className="w-5 h-5" /> : <VideoOff className="w-5 h-5" />}
                      </button>
                      <button 
                        onClick={() => setAudioEnabled(!audioEnabled)}
                        className={cn(
                          "p-3 rounded-xl transition-all backdrop-blur-md",
                          audioEnabled ? "bg-white/20 text-white hover:bg-white/30" : "bg-red-500 text-white"
                        )}
                        title={audioEnabled ? "Mute Microphone" : "Unmute Microphone"}
                      >
                        {audioEnabled ? <Mic className="w-5 h-5" /> : <MicOff className="w-5 h-5" />}
                      </button>
                      
                      {audioEnabled && (
                        <div className="flex items-center gap-1 px-3 py-2 bg-white/20 backdrop-blur-md rounded-xl border border-white/10">
                          {[...Array(5)].map((_, i) => (
                            <motion.div 
                              key={i}
                              animate={{ 
                                height: Math.max(4, (audioLevel / 100) * (12 + i * 4))
                              }}
                              className="w-1 bg-indigo-400 rounded-full"
                            />
                          ))}
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="space-y-4">
                    <div className="flex items-center justify-between">
                      <h4 className="font-bold text-neutral-700">Your Response</h4>
                      {isRecording && (
                        <div className="flex items-center gap-2 text-red-500 font-bold text-sm animate-pulse">
                          <div className="w-2 h-2 bg-red-500 rounded-full" />
                          Recording...
                        </div>
                      )}
                    </div>
                    <div className="p-4 bg-neutral-50 border border-neutral-200 rounded-xl min-h-[120px] text-neutral-600 leading-relaxed italic">
                      {transcript || "Click the microphone to start speaking your answer..."}
                    </div>
                    <div className="flex items-center gap-4">
                      <button 
                        onClick={toggleRecording}
                        className={cn(
                          "flex-1 py-4 rounded-xl font-bold flex items-center justify-center gap-2 transition-all active:scale-95",
                          isRecording 
                            ? "bg-red-500 text-white hover:bg-red-600 shadow-lg shadow-red-100" 
                            : "bg-indigo-600 text-white hover:bg-indigo-700 shadow-lg shadow-indigo-100"
                        )}
                      >
                        {isRecording ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
                        {isRecording ? "Stop Recording" : "Start Speaking"}
                      </button>
                      <button 
                        onClick={handleNextQuestion}
                        disabled={!transcript && !isRecording}
                        className="px-8 py-4 bg-neutral-900 text-white rounded-xl font-bold hover:bg-neutral-800 transition-all disabled:opacity-50 active:scale-95 flex items-center gap-2"
                      >
                        {currentQuestionIndex === questions.length - 1 ? "Finish" : "Next"}
                        <ChevronRight className="w-5 h-5" />
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              <div className="space-y-6">
                <div className="bg-white p-6 rounded-3xl border border-neutral-200 shadow-sm">
                  <h4 className="font-bold mb-4 flex items-center gap-2">
                    <BrainCircuit className="text-indigo-600 w-5 h-5" />
                    AI Insights
                  </h4>
                  <ul className="space-y-4 text-sm text-neutral-600">
                    <li className="flex gap-3">
                      <div className="w-5 h-5 bg-indigo-50 rounded-full flex items-center justify-center flex-shrink-0 text-indigo-600 font-bold text-[10px]">1</div>
                      <p>Our models analyze semantic relevance and communication flow in real-time.</p>
                    </li>
                    <li className="flex gap-3">
                      <div className="w-5 h-5 bg-indigo-50 rounded-full flex items-center justify-center flex-shrink-0 text-indigo-600 font-bold text-[10px]">2</div>
                      <p>Try to be specific. Deep learning evaluation favors concrete examples and results.</p>
                    </li>
                    <li className="flex gap-3">
                      <div className="w-5 h-5 bg-indigo-50 rounded-full flex items-center justify-center flex-shrink-0 text-indigo-600 font-bold text-[10px]">3</div>
                      <p>Confidence is measured by tone and clarity. Speak with conviction.</p>
                    </li>
                  </ul>
                </div>
                <div className="bg-indigo-600 p-6 rounded-3xl text-white shadow-xl shadow-indigo-100">
                  <h4 className="font-bold mb-2">Deep Learning Mode</h4>
                  <p className="text-indigo-100 text-sm mb-4">Advanced neural analysis is active. Your responses are being evaluated against industry benchmarks.</p>
                  <div className="w-full h-1 bg-white/20 rounded-full overflow-hidden">
                    <motion.div 
                      animate={{ x: ["-100%", "100%"] }}
                      transition={{ duration: 2, repeat: Infinity, ease: "linear" }}
                      className="w-1/2 h-full bg-white/60"
                    />
                  </div>
                </div>
              </div>
            </motion.div>
          )}

          {view === "feedback" && (
            <motion.div 
              key="feedback"
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              className="space-y-8"
            >
              <div className="text-center mb-12">
                <h2 className="text-4xl font-extrabold mb-4">Deep Learning <span className="text-indigo-600">Analysis Report</span></h2>
                <p className="text-neutral-500">Multidimensional evaluation powered by advanced neural networks.</p>
              </div>

              {isEvaluating ? (
                <div className="flex flex-col items-center justify-center py-20 gap-6">
                  <RefreshCw className="w-16 h-16 text-indigo-600 animate-spin" />
                  <div className="text-center">
                    <h3 className="text-xl font-bold mb-2">Running Neural Analysis...</h3>
                    <p className="text-neutral-500">Processing semantic data and communication patterns.</p>
                  </div>
                </div>
              ) : (
                <div className="space-y-8">
                  {questions.map((q, i) => {
                    const feedback = feedbacks[q.id];
                    if (!feedback) return null;
                    return (
                      <div key={q.id} className="bg-white rounded-3xl border border-neutral-200 shadow-lg overflow-hidden">
                        <div className="p-8 border-b border-neutral-100 flex flex-col md:flex-row md:items-center justify-between gap-6">
                          <div className="space-y-2">
                            <span className="text-xs font-bold text-indigo-600 uppercase tracking-widest">Question {i + 1}</span>
                            <h4 className="text-xl font-bold text-neutral-900">{q.text}</h4>
                          </div>
                          <div className="flex items-center gap-4">
                            <div className="text-right">
                              <div className="text-3xl font-black text-indigo-600">{feedback.score}%</div>
                              <div className="text-xs font-bold text-neutral-400 uppercase">Overall Score</div>
                            </div>
                            <div className={cn(
                              "w-12 h-12 rounded-full flex items-center justify-center",
                              feedback.score >= 80 ? "bg-green-50 text-green-600" : 
                              feedback.score >= 60 ? "bg-yellow-50 text-yellow-600" : "bg-red-50 text-red-600"
                            )}>
                              {feedback.score >= 80 ? <CheckCircle className="w-6 h-6" /> : <AlertCircle className="w-6 h-6" />}
                            </div>
                          </div>
                        </div>
                        <div className="p-8 grid grid-cols-1 lg:grid-cols-3 gap-8 bg-neutral-50/50">
                          <div className="lg:col-span-1 flex flex-col items-center justify-center bg-white p-6 rounded-2xl border border-neutral-100 shadow-sm min-h-[300px]">
                            <h5 className="font-bold text-neutral-900 mb-4 flex items-center gap-2">
                              <BarChart3 className="w-4 h-4 text-indigo-600" /> Skill Radar
                            </h5>
                            <div className="w-full h-[250px]">
                              <ResponsiveContainer width="100%" height="100%">
                                <RadarChart cx="50%" cy="50%" outerRadius="80%" data={getRadarData(feedback)}>
                                  <PolarGrid stroke="#e5e7eb" />
                                  <PolarAngleAxis dataKey="subject" tick={{ fill: '#6b7280', fontSize: 10 }} />
                                  <PolarRadiusAxis angle={30} domain={[0, 100]} tick={false} axisLine={false} />
                                  <Radar
                                    name="Skills"
                                    dataKey="A"
                                    stroke="#4f46e5"
                                    fill="#4f46e5"
                                    fillOpacity={0.6}
                                  />
                                </RadarChart>
                              </ResponsiveContainer>
                            </div>
                          </div>
                          <div className="lg:col-span-1 space-y-6">
                            <div>
                              <h5 className="font-bold text-neutral-900 mb-3 flex items-center gap-2">
                                <Star className="w-4 h-4 text-green-500 fill-green-500" /> Key Strengths
                              </h5>
                              <ul className="space-y-2">
                                {feedback.strengths.map((s, idx) => (
                                  <li key={idx} className="flex gap-2 text-sm text-neutral-600">
                                    <div className="w-1.5 h-1.5 bg-green-500 rounded-full mt-1.5 flex-shrink-0" />
                                    {s}
                                  </li>
                                ))}
                              </ul>
                            </div>
                            <div>
                              <h5 className="font-bold text-neutral-900 mb-3 flex items-center gap-2">
                                <Target className="w-4 h-4 text-red-500" /> Areas for Improvement
                              </h5>
                              <ul className="space-y-2">
                                {feedback.weaknesses.map((w, idx) => (
                                  <li key={idx} className="flex gap-2 text-sm text-neutral-600">
                                    <div className="w-1.5 h-1.5 bg-red-500 rounded-full mt-1.5 flex-shrink-0" />
                                    {w}
                                  </li>
                                ))}
                              </ul>
                            </div>
                          </div>
                          <div className="lg:col-span-1 space-y-6">
                            <div className="bg-white p-6 rounded-2xl border border-neutral-100 shadow-sm">
                              <h5 className="font-bold text-neutral-900 mb-3 flex items-center gap-2">
                                <BrainCircuit className="w-4 h-4 text-indigo-600" /> Neural Suggestions
                              </h5>
                              <div className="space-y-3">
                                {feedback.suggestions.map((s, idx) => (
                                  <div key={idx} className="p-3 bg-indigo-50/50 rounded-xl text-sm text-indigo-900 border border-indigo-100">
                                    {s}
                                  </div>
                                ))}
                              </div>
                            </div>
                            <div className="prose prose-sm max-w-none">
                              <h5 className="font-bold text-neutral-900 mb-2">Deep Learning Summary</h5>
                              <p className="text-neutral-600 leading-relaxed italic">
                                "{feedback.overallFeedback}"
                              </p>
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                  <div className="flex justify-center pt-8">
                    <button 
                      onClick={() => setView("setup")}
                      className="px-10 py-4 bg-indigo-600 text-white rounded-2xl font-bold text-lg hover:bg-indigo-700 transition-all shadow-xl shadow-indigo-200 active:scale-95"
                    >
                      New AI Session
                    </button>
                  </div>
                </div>
              )}
            </motion.div>
          )}

          {view === "history" && (
            <motion.div 
              key="history"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              className="max-w-4xl mx-auto"
            >
              <div className="flex items-center justify-between mb-10">
                <h2 className="text-3xl font-bold">Session History</h2>
                <button 
                  onClick={() => setView("setup")}
                  className="px-4 py-2 bg-indigo-600 text-white rounded-lg font-medium hover:bg-indigo-700 transition-all"
                >
                  New Interview
                </button>
              </div>
              
              <div className="space-y-4">
                {history.length > 0 ? (
                  history.map((session) => (
                    <div 
                      key={session.id} 
                      onClick={() => {
                        setQuestions(session.questions);
                        setFeedbacks(session.feedbacks);
                        setConfig(session.config);
                        setAnswers(session.answers);
                        setView("feedback");
                      }}
                      className="bg-white p-6 rounded-2xl border border-neutral-200 shadow-sm hover:shadow-md transition-all cursor-pointer group"
                    >
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-4">
                          <div className="w-12 h-12 bg-neutral-50 rounded-xl flex items-center justify-center group-hover:bg-indigo-50 transition-colors">
                            <Briefcase className="text-neutral-400 group-hover:text-indigo-600 w-6 h-6" />
                          </div>
                          <div>
                            <h4 className="font-bold text-neutral-900">{session.config.jobRole} Interview</h4>
                            <p className="text-sm text-neutral-500">
                              {new Date(session.date).toLocaleDateString()} • {session.questions.length} Questions
                            </p>
                          </div>
                        </div>
                        <div className="flex items-center gap-6">
                          <div className="text-right">
                            <div className="text-xl font-black text-indigo-600">{session.avgScore}%</div>
                            <div className="text-[10px] font-bold text-neutral-400 uppercase">Avg Score</div>
                          </div>
                          <ChevronRight className="text-neutral-300 group-hover:text-indigo-600 transition-colors" />
                        </div>
                      </div>
                    </div>
                  ))
                ) : (
                  <div className="text-center py-12 bg-neutral-100/50 rounded-3xl border-2 border-dashed border-neutral-200">
                    <History className="w-12 h-12 text-neutral-300 mx-auto mb-4" />
                    <p className="text-neutral-500 font-medium">No history found. Start your first session!</p>
                  </div>
                )}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </main>

      <footer className="border-t border-neutral-200 py-12 mt-20">
        <div className="max-w-6xl mx-auto px-6 flex flex-col md:flex-row items-center justify-between gap-8">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 bg-indigo-600 rounded-lg flex items-center justify-center">
              <BrainCircuit className="text-white w-5 h-5" />
            </div>
            <span className="text-lg font-bold tracking-tight text-neutral-900">Interview<span className="text-indigo-600">AI</span></span>
          </div>
          <div className="flex gap-8 text-sm font-medium text-neutral-500">
            <a href="#" className="hover:text-indigo-600 transition-colors">Privacy Policy</a>
            <a href="#" className="hover:text-indigo-600 transition-colors">Terms of Service</a>
            <a href="#" className="hover:text-indigo-600 transition-colors">Contact Support</a>
          </div>
          <p className="text-sm text-neutral-400">© 2026 InterviewAI. Powered by Deep Learning.</p>
        </div>
      </footer>
    </div>
  );
}
