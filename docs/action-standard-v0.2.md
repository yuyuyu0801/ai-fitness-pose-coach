# 动作标准研究记录：实验版 V0.2

本文件记录原型评分规则的素材来源、许可判断和局限。当前规则未经教练或临床验证。

## 可用于商业开发的参考素材

### 深蹲

- Wikimedia Commons `Squatting.jpg`：CC BY 4.0，包含深蹲动作序列。
  https://commons.wikimedia.org/wiki/File:Squatting.jpg
- Wikimedia Commons `Squats 01.gif`：CC BY 3.0，动态徒手深蹲。
  https://commons.wikimedia.org/wiki/File:Squats_01.gif
- Wikimedia Commons `Squats.gif`：CC BY-SA 4.0，动态深蹲轮廓。
  https://commons.wikimedia.org/wiki/File:Squats.gif
- Wikimedia Commons `Agachamento.gif`：CC BY-SA 4.0，真人徒手深蹲。
  https://commons.wikimedia.org/wiki/File:Agachamento.gif
- Wikimedia Commons `Squats.svg`：CC BY-SA 3.0，平行深蹲示意。
  https://commons.wikimedia.org/wiki/File:Squats.svg
- Wikimedia Commons `Kettlebell Racked Squats (side view).webm`：CC BY-SA 4.0，侧面负重深蹲；仅作运动轨迹交叉参考，不直接作为徒手深蹲阈值。
  https://commons.wikimedia.org/wiki/File:Kettlebell_Racked_Squats_(side_view).webm
- `workout-free-videos`：整库 CC0，包含深蹲视频；负重形式只作辅助参考。
  https://github.com/namnq/workout-free-videos

Wikimedia Commons 的徒手深蹲分类目前列出 27 个文件，但其中包含单腿深蹲、椅子深蹲、历史图片及非教学照片，不能把全部文件都当成标准动作。

### 站立髋外展（正面侧抬腿）

- Barker 等人的 CORKA 补充材料：CC BY 4.0，包含 `Standing hip abduction` 照片（动作代码 6D）。
  https://bmjopen.bmj.com/content/bmjopen/11/8/e052598.full.pdf

## 只用于动作原则交叉核对、不复制进产品

- East Lancashire Hospitals NHS Trust：`Hip Abduction in Standing` 视频。网页未提供适合产品再分发的开放许可。
  https://elht.nhs.uk/services/integrated-msk-pain-and-rheumatology-service/patient-information/exercises/lower-limb-videos
- American Association of Hip and Knee Surgeons：站立髋外展说明。未确认图片的开放再利用许可。
  https://hipkneeinfo.org/wp-content/uploads/2024/06/hip-exercises-print-guide.pdf
- Foldager 等人的 BMJ Open 2024 补充材料包含体重深蹲和髋外展照片，但许可为 CC BY-NC 4.0，不用于未来商业版本的素材或数据。
  https://bmjopen.bmj.com/content/bmjopen/14/6/e078726.full.pdf
- `free-exercise-db-with-videos` 的代码和文字元数据采用 MIT，但演示视频仅说明由维护者获准再分发，未给出同样清晰的逐视频开放许可，因此不把视频纳入商业训练集。
  https://github.com/harshvishu/free-exercise-db-with-videos

## V0.2 的原则

- 评分只在所选动作需要的关键点完整可见时进行；手腕不作为深蹲或站立侧抬腿的必需关键点。
- 深蹲侧面规则观察完整动作、相对深度、相对起始站姿的躯干变化、脚跟稳定和节奏。
- 不把“膝盖超过脚尖”直接判为错误，因为站距、脚尖角度、人体比例和动作目标都会改变深蹲运动学。
- 站立侧抬腿正面规则观察完整动作、抬腿幅度、躯干侧移、骨盆倾斜、支撑腿和抬起腿的膝关节稳定及节奏。
- 当前阈值集中在 `SCORING_STANDARD` 配置中，后续可用用户视频和教练审核结果替换。

## 用户校准视频协议

共拍 8 条视频、40 次动作；每条连续 5 次，视频从动作开始前 3 秒录到结束后 3 秒。

- 深蹲共 4 条、20 次：侧面拍摄，一条自然动作、一条刻意较浅、一条刻意较快、一条脚跟轻微抬起。不要故意做疼痛或危险动作。
- 站立侧抬腿共 4 条、20 次：正面拍摄，左腿自然动作一条、右腿自然动作一条、身体明显侧倾一条、膝盖轻微弯曲或借助惯性一条。
- 摄像头固定、全身和双脚完整入镜，画面至少 720p，推荐 30 fps，不使用镜子或滤镜。
- 同时提交身高范围、摄像头距地高度、人与摄像头距离、动作名称、拍摄方向，以及每条视频中哪些动作是故意演示的错误。




