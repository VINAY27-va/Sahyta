import React, { useState, useEffect, useRef } from 'react';
import { useTranslation } from '../utils/i18n';
import { Mic, MicOff } from 'lucide-react';

export default function VoiceAssistant({ onCommand }) {
  const { t, locale } = useTranslation();
  const [isListening, setIsListening] = useState(false);
  const [transcript, setTranscript] = useState('');
  const [unsupported, setUnsupported] = useState(false);
  const recognitionRef = useRef(null);

  useEffect(() => {
    // Setup Speech Recognition
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      setUnsupported(true);
      return;
    }

    const rec = new SpeechRecognition();
    rec.continuous = false;
    rec.interimResults = false;
    // Map locale to recognition language
    rec.lang = locale === 'hi' ? 'hi-IN' : locale === 'ta' ? 'ta-IN' : locale === 'te' ? 'te-IN' : locale === 'kn' ? 'kn-IN' : locale === 'ml' ? 'ml-IN' : locale === 'mr' ? 'mr-IN' : locale === 'bn' ? 'bn-IN' : locale === 'gu' ? 'gu-IN' : locale === 'pa' ? 'pa-IN' : locale === 'or' ? 'or-IN' : locale === 'ur' ? 'ur-IN' : 'en-US';

    rec.onstart = () => {
      setIsListening(true);
      setTranscript('');
    };

    rec.onresult = (event) => {
      const resultText = event.results[0][0].transcript;
      setTranscript(resultText);
      parseCommand(resultText);
    };

    rec.onerror = (event) => {
      console.error('Speech recognition error:', event.error);
      setIsListening(false);
    };

    rec.onend = () => {
      setIsListening(false);
    };

    recognitionRef.current = rec;
  }, [locale]);

  const toggleListening = () => {
    if (unsupported) return;
    if (isListening) {
      recognitionRef.current.stop();
    } else {
      recognitionRef.current.start();
    }
  };

  const parseCommand = (text) => {
    const cleanText = text.toLowerCase().trim();
    console.log('Voice Command input:', cleanText);

    // Command patterns across multiple languages
    const cmdMap = {
      sos: ['sos', 'emergency', 'danger', 'एसओएस', 'உதவி', 'సహాయం', 'ಸಹಾಯ', 'അടിയന്തരാവസ്ഥ'],
      camp: ['camp', 'relief', 'shelter', 'शिविर', 'முகாம்', 'శిబిరం', 'ಶಿಬಿರ', 'ക്യാമ്പ്'],
      safe: ['safe', 'i am safe', 'safe now', 'सुरक्षित', 'பாதுகாப்பு', 'సురక్షితం', 'ಸುರಕ್ಷಿತ', 'സുരക്ഷിതൻ'],
      hospital: ['hospital', 'doctor', 'clinic', 'अस्पताल', 'மருத்துவமனை', 'ఆసుపత్రి', 'ಆಸ್ಪತ್ರೆ', 'ആശുപത്രി'],
      route: ['route', 'road', 'block', 'मार्ग', 'ಪாதை', 'మార్గం', 'ರಸ್ತೆ', 'വഴി'],
      help: ['help', 'call', 'police', 'मदद', 'உதவி', 'సహాయం', 'ಸಹಾಯ', 'സഹായം']
    };

    let matched = null;
    for (const [cmd, keywords] of Object.entries(cmdMap)) {
      if (keywords.some(k => cleanText.includes(k))) {
        matched = cmd;
        break;
      }
    }

    if (matched && onCommand) {
      onCommand(matched);
      speakFeedback(matched);
    }
  };

  const speakFeedback = (cmd) => {
    if ('speechSynthesis' in window) {
      let feedback = '';
      switch (cmd) {
        case 'sos':
          feedback = t('sos_sent');
          break;
        case 'camp':
          feedback = t('camp_found');
          break;
        case 'safe':
          feedback = t('marked_safe');
          break;
        case 'hospital':
          feedback = 'Finding nearest hospital';
          break;
        case 'route':
          feedback = t('route_reported');
          break;
        case 'help':
          feedback = 'Dialing emergency response services 112';
          break;
        default:
          feedback = 'Command understood';
      }
      
      const utterance = new SpeechSynthesisUtterance(feedback);
      utterance.lang = locale;
      window.speechSynthesis.speak(utterance);
    }
  };

  if (unsupported) return null; // Silently fallback/hide voice mic if unsupported

  return (
    <div className="voice-fab">
      <button
        onClick={toggleListening}
        className={`voice-fab-btn${isListening ? ' listening' : ''}`}
        title="Voice Control (Hands-Free Mode)"
      >
        {isListening ? <Mic size={18} /> : <MicOff size={18} />}
      </button>

      <div className="voice-fab-text">
        <strong>
          {isListening ? t('listen') : t('voice_command')}
        </strong>
        <div>
          {isListening
            ? 'Say "Send SOS", "Find camp", "I am safe", "Find hospital"'
            : transcript || 'Click microphone to command'}
        </div>
      </div>
    </div>
  );
}
