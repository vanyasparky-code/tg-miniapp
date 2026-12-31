const {execFile}=require("node:child_process");
const {promisify}=require("node:util");
const {writeFile}=require("node:fs/promises");
const path=require("node:path");
const exec=promisify(execFile);

async function assembleParody({ffmpeg,ffprobe,workdir,font,files}){
  if(files.length<2||files.length>4)throw Error("Invalid input count");
  if(!/^[a-zA-Z0-9_./ -]+$/.test(font))throw Error("Invalid font path");
  const inspect=async file=>JSON.parse((await exec(ffprobe,["-v","error","-show_streams","-show_format","-of","json",file],{timeout:20_000})).stdout);
  const durations=[];
  for(const file of files){
    const data=await inspect(file),duration=Number(data.format.duration);
    if(!Number.isFinite(duration)||duration<=0||
      !["audio","video"].every(type=>data.streams.some(track=>track.codec_type===type)))throw Error("Missing required media streams");
    durations.push(duration);
  }
  if(durations[0]>30||durations.slice(1).some(n=>n<3.96||n>15.15)||
      durations.slice(1).reduce((a,b)=>a+b,0)>45.2)throw Error("Unexpected clip duration");
  await writeFile(path.join(workdir,"label.txt"),"ИИ-пародия\nНе официальное обращение\n");
  const filters=durations.flatMap((n,i)=>[
    `[${i}:v:0]setpts=PTS-STARTPTS,scale=1280:720:force_original_aspect_ratio=decrease:force_divisible_by=2,pad=1280:720:(ow-iw)/2:(oh-ih)/2,setsar=1,fps=25,tpad=stop_mode=clone:stop_duration=${n},trim=duration=${n}[v${i}]`,
    `[${i}:a:0]aresample=48000,aformat=channel_layouts=stereo,asetpts=PTS-STARTPTS,apad=pad_dur=${n},atrim=duration=${n}[a${i}]`,
  ]);
  filters.push(durations.map((_,i)=>`[v${i}][a${i}]`).join("")+`concat=n=${files.length}:v=1:a=1[combined][audio]`);
  filters.push(`[combined]drawbox=x=0:y=0:w=iw:h=102:color=black@0.82:t=fill,drawtext=fontfile='${font}':textfile=label.txt:fontsize=32:fontcolor=white:x=(w-tw)/2:y=11:line_spacing=5[video]`);
  const output=path.join(workdir,"verified.mp4");
  await exec(ffmpeg,["-nostdin","-v","error",...files.flatMap(file=>["-i",file]),"-filter_complex",filters.join(";"),"-map","[video]","-map","[audio]","-c:v","libx264","-preset","fast","-crf","20","-pix_fmt","yuv420p","-c:a","aac","-b:a","160k","-movflags","+faststart",output],{cwd:workdir,timeout:180_000});
  const check=await inspect(output),video=check.streams.find(t=>t.codec_type==="video"),audio=check.streams.find(t=>t.codec_type==="audio");
  if(video?.codec_name!=="h264"||video.width!==1280||video.height!==720||audio?.codec_name!=="aac"
     ||Math.abs(Number(check.format.duration)-durations.reduce((a,b)=>a+b,0))>0.15
     ||!Number.isFinite(Number(audio.duration))||!Number.isFinite(Number(video.duration))
     ||Math.abs(Number(audio.duration)-Number(video.duration))>0.15)throw Error("Unverified assembly");
  return output;
}

module.exports={assembleParody};
