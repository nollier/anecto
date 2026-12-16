import json,subprocess
V="V89xYNOQ939VAo6x"  # Blandine
seg=[("s1","Tu connais vraiment ta ville ?"),("s2","Une anecdote vraie. Chaque jour !"),("s3","Deux minutes de lecture. Sourcée !"),("s4","Zéro scroll. Zéro pub !"),("s5","Et la suite ? C'est toi qui la votes !"),("s6","Anecto. Gratuit. Télécharge l'app !")]
for n,txt in seg:
  subprocess.run(["curl","-s","-m","90","-o",f"{n}.wav","-X","POST","https://api.gradium.ai/api/post/speech/tts","-H","Content-Type: application/json","-d",json.dumps({"text":txt,"voice_id":V,"output_format":"wav","only_audio":True})],check=True)
  subprocess.run(["ffmpeg","-y","-loglevel","error","-i",f"{n}.wav","-af","silenceremove=start_periods=1:start_threshold=-45dB,areverse,silenceremove=start_periods=1:start_threshold=-45dB,areverse,atempo=1.12",f"{n}t.wav"],check=True)
  print(n,subprocess.check_output(["ffprobe","-v","error","-show_entries","format=duration","-of","csv=p=0",f"{n}t.wav"]).decode().strip())
