# Roadmap

1. Make the player clear the fog layer by layer, so the photo is hard to reach and shows only behind the last layer.
   - One swipe clears only the nearest layer. The fog in front holds the wind back, so almost no wind reaches the fog behind it.
   - About eight passes over one place open the photo there. A railing, the road and the sky need the same number of passes, with every algorithm.
   - The player sees how deep they are: first an even grey wall, then blurred patches in the colours of the photo, then outlines, and behind the last layer the photo itself.
   - The borders between layers are soft and show no steps.
   - A "Layers" slider in the settings sets how many passes the photo takes.
   - A vortex stays the strong move: it clears all layers in its eye.
2. Let the last haze melt by itself once about nine tenths of the photo are visible. After that the photo stays clear until the fog starts again.
3. Open a random autumn scene from several photos on each visit.
   - Which photos? The user provides them, or approves freely licensed ones.
4. Show finer depth detail: lamp posts, people, railings and sculptures stop the fog.
   - Should the depth map combine the reference map from the user with the model's metric scale? The user provides the reference map as a file.
5. Run on browsers without WebGPU.
   - Is a WebGL2 version with one solver wanted? The user answers.
