import aiKb from '../data/ai-kb.json';

class OfflineAI {
  constructor() {
    this.pipeline = null;
    this.isLoaded = false;
    this.downloadProgress = 0;
    this.isDownloading = false;
  }

  // Check if device memory is too low (< 2GB)
  isLowMemoryDevice() {
    if (navigator.deviceMemory && navigator.deviceMemory < 2) {
      return true;
    }
    return false;
  }

  // Boundary check to enforce hard rules:
  // - Never assign injury severity scores (1-10)
  // - Never trigger hospital alarms
  // - Never make triage decisions
  boundaryCheck(question) {
    const q = question.toLowerCase();
    const keywords = [
      'score', 'severity', 'how bad', 'triage', 'casualty score', 'injury score',
      'grade', 'level of injury', 'classify injury', 'assess injury', 'rank injury'
    ];
    
    // Check if the question looks like it's asking for a medical rating/score or triage classification
    const isMedicalQuery = keywords.some(k => q.includes(k));
    
    if (isMedicalQuery) {
      return "Please consult the medical professional on duty for injury assessment. Injury severity scores (1-10) must only be assigned by human medical staff.";
    }
    return null;
  }

  async download(onProgress) {
    if (this.isLoaded) return;
    this.isDownloading = true;

    try {
      // Check device memory beforehand
      if (this.isLowMemoryDevice()) {
        console.warn('Low memory device detected. Silently falling back to Layer 1 KB.');
        onProgress(100);
        this.isDownloading = false;
        return;
      }

      // Load transformers dynamically from CDN to bypass bundle size constraints
      if (!window.transformers) {
        await new Promise((resolve, reject) => {
          const script = document.createElement('script');
          script.src = 'https://cdn.jsdelivr.net/npm/@xenova/transformers@2.17.2';
          script.onload = resolve;
          script.onerror = () => reject(new Error('Failed to load Transformers.js script from CDN'));
          document.head.appendChild(script);
        });
      }

      const { pipeline, env } = window.transformers;

      // Configure Transformers.js to use Cache Storage
      env.useBrowserCache = true;
      env.allowLocalModels = false;

      // TinyLlama-1.1B quantized model pipeline
      // Since it's a ~700MB model, progress updates will be fired
      this.pipeline = await pipeline('text-generation', 'Xenova/TinyLlama-1.1B-Chat-v1.0', {
        progress_callback: (data) => {
          if (data.status === 'progress') {
            this.downloadProgress = data.progress;
            if (onProgress) onProgress(data.progress);
          } else if (data.status === 'ready') {
            this.downloadProgress = 100;
            if (onProgress) onProgress(100);
          }
        }
      });

      this.isLoaded = true;
      localStorage.setItem('sahyta_offline_ai_downloaded', 'true');
    } catch (err) {
      console.error('Transformers.js model download/loading failed:', err);
      // Fallback silently to Layer 1
      this.isLoaded = false;
    } finally {
      this.isDownloading = false;
    }
  }

  async load() {
    if (this.isLoaded) return true;
    
    // Check if user previously downloaded it
    const isDownloaded = localStorage.getItem('sahyta_offline_ai_downloaded') === 'true';
    if (isDownloaded && !this.isLowMemoryDevice()) {
      try {
        await this.download();
        return this.isLoaded;
      } catch (e) {
        return false;
      }
    }
    return false;
  }

  deleteModel() {
    this.pipeline = null;
    this.isLoaded = false;
    this.downloadProgress = 0;
    localStorage.removeItem('sahyta_offline_ai_downloaded');
    // Clear standard browser cache storage if transformers created one
    if (window.caches) {
      caches.delete('transformers-cache');
    }
  }

  ruleBasedFallback(question, disasterType) {
    const q = question.toLowerCase();
    
    // First Aid Lookups
    for (const [key, advice] of Object.entries(aiKb.first_aid)) {
      if (q.includes(key) || (key === 'cpr' && q.includes('c.p.r.'))) {
        return `[First Aid Guidelines: ${key.toUpperCase()}]\n${advice}`;
      }
    }

    // Disaster prep lookups
    const type = disasterType?.toLowerCase() || '';
    if (aiKb.disasters[type]) {
      const info = aiKb.disasters[type];
      if (q.includes('prep') || q.includes('pack') || q.includes('prepare') || q.includes('checklist')) {
        return `[Prep Checklist for ${type.toUpperCase()}]\n- ${info.prep.join('\n- ')}`;
      }
      return `[Response Guidelines for ${type.toUpperCase()}]\n${info.response}`;
    }

    // Emergency kit lookup
    if (q.includes('kit') || q.includes('pack') || q.includes('bag') || q.includes('supplies')) {
      return `[Emergency Kit Recommendations]\n- ${aiKb.emergency_kit.join('\n- ')}`;
    }

    // Water purification
    if (q.includes('water') || q.includes('drink') || q.includes('purify') || q.includes('clean')) {
      return `[Water Purification Methods]\n- ${aiKb.water_purification.join('\n- ')}`;
    }

    // Shelter building
    if (q.includes('shelter') || q.includes('tent') || q.includes('stay') || q.includes('house')) {
      return `[Makeshift Shelter Instructions]\n- ${aiKb.shelter_building.join('\n- ')}`;
    }

    // Special population
    if (q.includes('elderly') || q.includes('old')) {
      return `[Assisting Elderly Populations]\n${aiKb.special_populations.elderly}`;
    }
    if (q.includes('child') || q.includes('kid') || q.includes('baby')) {
      return `[Assisting Children]\n${aiKb.special_populations.children}`;
    }
    if (q.includes('disabled') || q.includes('handicap') || q.includes('wheelchair')) {
      return `[Assisting Disabled Populations]\n${aiKb.special_populations.disabled}`;
    }

    // Fallback general advice
    return "I am the SAHYTA offline assistant. I can guide you on First Aid (bleeding, fractures, CPR, drowning, burns, snakebites, poisoning, shock) or Disaster Preparation. Please specify the issue clearly.";
  }

  async chat(question, disasterType, language = 'en') {
    // 1. Hard medical boundary check
    const boundaryRefusal = this.boundaryCheck(question);
    if (boundaryRefusal) return boundaryRefusal;

    // 2. Fall back to Layer 1 if Model not loaded
    if (!this.isLoaded) {
      return this.ruleBasedFallback(question, disasterType);
    }

    // 3. Layer 2 Model Inference
    try {
      const sysPrompt = `You are a disaster first-aid assistant for India. Answer in language code: ${language}. Be extremely concise. Never assign injury scores. You give advisory information only.`;
      const prompt = `<|system|>\n${sysPrompt}</s>\n<|user|>\nDisaster Context: ${disasterType || 'General'}. Question: ${question}</s>\n<|assistant|>\n`;

      const output = await this.pipeline(prompt, {
        max_new_tokens: 120,
        temperature: 0.2,
        do_sample: false,
        top_k: 1
      });

      let text = output[0]?.generated_text || '';
      // Strip prompt out if included
      if (text.includes('<|assistant|>\n')) {
        text = text.split('<|assistant|>\n').pop();
      }
      return text.trim();
    } catch (err) {
      console.error('Offline AI model inference failed, returning Layer 1 KB advice:', err);
      return this.ruleBasedFallback(question, disasterType);
    }
  }
}

export const offlineAI = new OfflineAI();
