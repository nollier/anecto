import json,subprocess,sys
V=sys.argv[1]
seg=[("s1",0.15,"Tu connais vraiment ta ville ?"),
("s2",2.75,"Chaque jour, une anecdote vraie sur ta ville. À l'heure de ton choix."),
("s3",6.3,"Deux minutes de lecture. Sourcée, vérifiable."),
("s4",10.5,"Zéro scroll. Zéro pub. Tu lis, c'est tout."),
("s5",13.6,"Et c'est la communauté qui vote la suite."),
("s6",17.5,"Anecto. Gratuit, sur App Store et Google Play.")]
for n,t,txt in seg:
  subprocess.run(["curl","-s","-m","90","-o",f"{n}.wav","-X","POST","https://api.gradium.ai/api/post/speech/tts","-H","Content-Type: application/json","-d",json.dumps({"text":txt,"voice_id":V,"output_format":"wav","only_audio":True})],check=True)
  d=float(subprocess.check_output(["ffprobe","-v","error","-show_entries","format=duration","-of","csv=p=0",f"{n}.wav"]))
  print(n,t,round(d,2),"fin",round(t+d,2))
json.dump(seg,open("seg.json","w"))
