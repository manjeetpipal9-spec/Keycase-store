package com.keycase.maruti

import android.Manifest
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Bundle
import android.speech.RecognitionListener
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import android.speech.tts.TextToSpeech
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Button
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.darkColorScheme
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp
import java.util.Locale

class MainActivity : ComponentActivity(), TextToSpeech.OnInitListener {
    private var speechRecognizer: SpeechRecognizer? = null
    private var tts: TextToSpeech? = null
    private var transcript by mutableStateOf("")
    private var status by mutableStateOf("Ready. Tap the microphone to speak.")
    private var speakingReady = false

    private val permissionRequest = registerForActivityResult(
        ActivityResultContracts.RequestPermission()
    ) { granted ->
        if (granted) startListening() else status = "Microphone permission is required for voice input."
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        tts = TextToSpeech(this, this)
        setContent {
            MaterialTheme(colorScheme = darkColorScheme(
                primary = Color(0xFF42B9FF),
                background = Color(0xFF071426),
                surface = Color(0xFF10233B)
            )) {
                Surface(modifier = Modifier.fillMaxSize(), color = Color(0xFF071426)) {
                    Column(
                        modifier = Modifier.fillMaxSize().padding(22.dp),
                        horizontalAlignment = Alignment.CenterHorizontally,
                        verticalArrangement = Arrangement.Center
                    ) {
                        Text("KRISHAN", style = MaterialTheme.typography.headlineLarge, color = Color(0xFF75CCFF))
                        Text("PERSONAL AI ASSISTANT", color = Color(0xFF9CB9D4))
                        Spacer(Modifier.height(28.dp))
                        Surface(shape = CircleShape, color = Color(0xFF123B60), modifier = Modifier.padding(8.dp)) {
                            Text("M", modifier = Modifier.padding(horizontal = 42.dp, vertical = 30.dp),
                                style = MaterialTheme.typography.displayLarge, color = Color(0xFF8BD7FF))
                        }
                        Spacer(Modifier.height(18.dp))
                        Text(status, color = Color(0xFFB8C9D9))
                        Spacer(Modifier.height(18.dp))
                        OutlinedTextField(
                            value = transcript,
                            onValueChange = { transcript = it },
                            modifier = Modifier.fillMaxWidth(),
                            label = { Text("Speak or type a command") },
                            shape = RoundedCornerShape(16.dp)
                        )
                        Spacer(Modifier.height(14.dp))
                        Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                            Button(onClick = {
                                if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) {
                                    startListening()
                                } else permissionRequest.launch(Manifest.permission.RECORD_AUDIO)
                            }) { Text("🎙 Speak") }
                            Button(onClick = { speak("जी, बताइए। मैं KRISHAN हूँ।") }) { Text("Test voice") }
                        }
                        Spacer(Modifier.height(16.dp))
                        Text(
                            "Starter build: AI brain, phone actions and website controls will be connected through a secure backend in later stages.",
                            color = Color(0xFF819AB3),
                            style = MaterialTheme.typography.bodySmall
                        )
                    }
                }
            }
        }
    }

    private fun startListening() {
        if (!SpeechRecognizer.isRecognitionAvailable(this)) {
            status = "Speech recognition is not available on this device."
            return
        }
        speechRecognizer?.destroy()
        speechRecognizer = SpeechRecognizer.createSpeechRecognizer(this).also { recognizer ->
            recognizer.setRecognitionListener(object : RecognitionListener {
                override fun onReadyForSpeech(params: Bundle?) { status = "Listening…" }
                override fun onBeginningOfSpeech() { status = "I’m listening…" }
                override fun onRmsChanged(rmsdB: Float) {}
                override fun onBufferReceived(buffer: ByteArray?) {}
                override fun onEndOfSpeech() { status = "Processing speech…" }
                override fun onError(error: Int) { status = "Could not recognize speech. Please try again." }
                override fun onResults(results: Bundle?) {
                    transcript = results?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)?.firstOrNull().orEmpty()
                    status = if (transcript.isBlank()) "No speech detected." else "Command captured. Secure AI connection is the next build stage."
                }
                override fun onPartialResults(partialResults: Bundle?) {}
                override fun onEvent(eventType: Int, params: Bundle?) {}
            })
            val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
                putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
                putExtra(RecognizerIntent.EXTRA_LANGUAGE, "hi-IN")
                putExtra(RecognizerIntent.EXTRA_LANGUAGE_PREFERENCE, "hi-IN")
                putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true)
            }
            recognizer.startListening(intent)
        }
    }

    private fun speak(message: String) {
        if (speakingReady) tts?.speak(message, TextToSpeech.QUEUE_FLUSH, null, "krishan-reply")
        else status = "Voice engine is starting."
    }

    override fun onInit(result: Int) {
        speakingReady = result == TextToSpeech.SUCCESS
        if (speakingReady) tts?.language = Locale("hi", "IN")
    }

    override fun onDestroy() {
        speechRecognizer?.destroy()
        tts?.shutdown()
        super.onDestroy()
    }
}
