const fetch = require("node-fetch")
const https = require("https")
const zlib = require("zlib")
const net = require("net")
const constants = require("./yt2009constants.json")
const yt2009exports = require("./yt2009exports")
const fs = require("fs")
const yt2009signin = require("./yt2009androidsignin")
const dominant_color = require("./dominant_color")
const config = require("./config.json")
const tokens = config.tokens || ["amogus"]
const logged_tokens = config.logged_tokens || []
const templocked_tokens = config.templocked_tokens || []
const useTShare = fs.existsSync("./yt2009ts.js")
const androidHeaders = {"headers": {
    "accept": "*/*",
    "accept-language": "en-US,en;q=0.9,pl;q=0.8",
    "content-type": "application/json",
    "cookie": "",
    "x-goog-authuser": "0",
    "user-agent": "com.google.android.youtube/21.16.256 (Linux; U; Android 14) gzip"
}}
const wlist = /discord.gg|tiktok|tik tok|pre-vevo|2023|lnk.to|official hd video|smarturl/gui
let ip_embed_cmpl = {}
let ratelimitData = {}
let ytConfigData = false;
const playerResponsePb = require("./proto/android_player_pb")
const sabrPb = require("./proto/sabr_pb")
const yt2009pot = require("./yt2009pot")
let playerParams = "YAHIAQG4BAHwBAH4BAGiBhUBO2AyIiLNmoS-Uloagnd1K2d5DPegCAE"
let fmodeCommunityPictureIds = {}
let wyjebaData = {}
let syncComments = {}
const hostname = config.alt_hostname
               ? `https://youtubei.googleapis.com`
               : `https://www.youtube.com`
let validationData = {}
let turbochargeProcessPulls = {}

let downloadRetryMax = 5;
if(config.dl_max_retry && !isNaN(parseInt(config.dl_max_retry))) {
    downloadRetryMax = parseInt(config.dl_max_retry)
}

function devlog(text) {
    if(config.env == "dev") {
        console.log(text)
    }
}

module.exports = {
    "time_to_seconds": function(input) {
        // time to seconds (01:00:00 -> 3600)
        let tr = 0;
    
        if(typeof(input) == "number") return input;
        let split = input.split(":")
        switch(split.length) {
            // ss
            case 1: {
                tr += parseInt(split[0])
                if(isNaN(parseInt(split[0]))) {
                    tr = 0;
                }
                break;
            }
            // mm:ss
            case 2: {
                tr += parseInt(split[0]) * 60
                tr += parseInt(split[1])
                break;
            }
            // hh:mm:ss
            case 3: {
                tr += parseInt(split[0]) * 3600
                tr += parseInt(split[1]) * 60
                tr += parseInt(split[2])
                break;
            }
        }
    
        return tr;
    },


    "seconds_to_time": function(input) {
        // seconds to time (192 -> 3:12)

        input = parseInt(input)

        let minutes = Math.floor(input / 60);
        let seconds = input % 60;

        let hourString = ""
		if(minutes >= 60) {
			hourString = Math.floor(minutes / 60) + ":"
			minutes = minutes % 60
            if(minutes < 10) {
                minutes = "0" + minutes
            }
		}

        if(seconds < 10) {
            seconds = "0" + seconds
        }

        return hourString + minutes + ":" + seconds;
    },


    "comments_viewmodel_parser": function(response, comment_flags, includeContinuation) {
        devlog("[dev] using comments_viewmodel_parser instead")
        let firstPinned = false;
        let commentsWithReplies = {}
        let continuationItems = []
        try {
            response.onResponseReceivedEndpoints.forEach(e => {
                if(e.reloadContinuationItemsCommand
                && e.reloadContinuationItemsCommand.continuationItems) {
                    continuationItems = e.reloadContinuationItemsCommand
                                         .continuationItems
                } else if(e.appendContinuationItemsAction
                && e.appendContinuationItemsAction.continuationItems) {
                    continuationItems = e.appendContinuationItemsAction
                                         .continuationItems
                }
            })
        }
        catch(error) {}
        try {
            if(continuationItems[0]
            && continuationItems[0].commentThreadRenderer) {
                let first =  continuationItems[0]
                             .commentThreadRenderer
                             .commentViewModel
                             .commentViewModel;
                if(first.pinnedText) {
                    firstPinned = true;
                }
            }

            continuationItems.forEach(z => {
                try {
                    let y = z.commentThreadRenderer.commentViewModel
                             .commentViewModel
                    let cId = y.commentId
                    if(z.commentThreadRenderer.replies) {
                        let r = z.commentThreadRenderer.replies
                                 .commentRepliesRenderer
                        let viewString = r.viewReplies.buttonRenderer
                                          .text.runs[0].text;
                        if((!r.contents || !r.contents[0])
                        && (r.subThreads && r.subThreads[0])) {
                            r.contents = r.subThreads
                        }
                        r = r.contents[0].continuationItemRenderer
                             .continuationEndpoint.continuationCommand
                             .token
                        let rCount = this.bareCount(viewString)
                        if(r && viewString) {
                            commentsWithReplies[cId] = [r, rCount]
                        }
                    }
                }
                catch(error) {}
            })
        }
        catch(error) {}
        let comments = []
        let heartedComments = []
        try {
            let i = 0;
            response.frameworkUpdates.entityBatchUpdate.mutations.forEach(m => {
                if(m.payload
                && m.payload.engagementToolbarStateEntityPayload
                && m.payload.engagementToolbarStateEntityPayload.key) {
                    let z = m.payload.engagementToolbarStateEntityPayload
                    if(z.heartState == "TOOLBAR_HEART_STATE_HEARTED") {
                        heartedComments.push(
                            m.payload.engagementToolbarStateEntityPayload.key
                        )
                    }
                }
            })
            response.frameworkUpdates.entityBatchUpdate.mutations.forEach(m => {
                if(m.payload
                && m.payload.commentEntityPayload) {
                    m = m.payload.commentEntityPayload
                    let content = m.properties.content.content.replace(
                        /\p{Other_Symbol}/gui, ""
                    )
                    let repliesData = false
                    try {
                        repliesData = commentsWithReplies[m.properties.commentId]
                    }
                    catch(error) {}
                    comments.push({
                        "authorAvatar": m.author.avatarThumbnailUrl,
                        "authorName": m.author.displayName.replace("@", ""),
                        "authorUrl": "/channel/" + m.author.channelId,
                        "authorId": m.author.channelId,
                        "content": content,
                        "time": comment_flags.includes("fake_comment_dates")
                                ? gen_fake_date()
                                : m.properties.publishedTime,
                        "likes": this.approxSubcount(
                            (m.toolbar.likeCountA11y
                            && m.toolbar.likeCountA11y.split(" ")[0])
                        ),
                        "pinned": (i == 0 && firstPinned),
                        "commentId": m.properties.commentId,
                        "r": repliesData,
                        "hearted": heartedComments.includes(
                            m.properties.toolbarStateKey
                        )
                    })
                    i++
                } else if(m.payload
                && m.payload.commentSurfaceEntityPayload) {
                    m = m.payload.commentSurfaceEntityPayload
                    let id = Buffer.from(this.base64FromUrl(m.key), "base64")
                                   .toString().slice(2)
                    let chars = []
                    let i = 0;
                    while(id.charCodeAt(i) > 32
                    && id.charCodeAt(i) < 124
                    && id.charAt(i) !== "/") {
                        chars.push(id.charAt(i))
                        i++
                    }
                    id = chars.join("").split("/")[0]
                    let commentIndex = comments.indexOf(comments.filter(s => {
                        return s.commentId == id
                    })[0])
                    if(commentIndex >= 0) {
                        // this one
                        if(m.imageAttachmentViewModel) {
                            try {
                                let a = m.imageAttachmentViewModel
                                         .commentImageAttachmentViewModel;
                                let url = a.image.sources[0].url
                                comments[commentIndex].attachmentUrl = url
                            }
                            catch(error){console.log(error)}
                        }
                        if(m.voiceReplyContainerViewModel) {
                            try {
                                let v = m.voiceReplyContainerViewModel
                                         .voiceReplyContainerViewModel
                                         .transcriptText.content
                                comments[commentIndex].voiceReplyTranscript = v
                            }
                            catch(error){console.log(error)}
                        }
                    }
                }
            })

            if(includeContinuation
            && continuationItems.length >= 1) {
                let last = continuationItems[continuationItems.length - 1]
                if(last.continuationItemRenderer) {
                    let token = last.continuationItemRenderer
                    if(token.continuationEndpoint) {
                        token = token.continuationEndpoint.continuationCommand
                                     .token
                    } else if(token.button) {
                        token = token.button.buttonRenderer.command
                                     .continuationCommand.token
                    } else {
                        token = false;
                    }
                    comments.push({
                        "continuation": token
                    })
                }
            }

            return comments;
        }
        catch(error) {
            console.log(error)
            return []
        }
    },

    
    "comments_parser": function(response, comment_flags, includeContinuation) {
        if(response.frameworkUpdates) {
            // parse viewmodel comments
            return this.comments_viewmodel_parser(
                response, comment_flags, includeContinuation
            )
        }
        // parse comments from json response
        comment_flags = comment_flags.replace("#", "").split(";")
        let gen_fake_date = this.genFakeDate
        let comments = []
        try {
            // get to the comments themselves
            if(!response.onResponseReceivedEndpoints) return [];
            response.onResponseReceivedEndpoints.forEach(received => {
                let endpoint = 
                received.reloadContinuationItemsCommand
                ? received.reloadContinuationItemsCommand
                : received.appendContinuationItemsAction
                if((endpoint.slot
                    && endpoint.slot == "RELOAD_CONTINUATION_SLOT_BODY")
                    || endpoint.continuationItems) {

                    // upon getting parse
                    let raw_comments = endpoint.continuationItems
                    raw_comments.forEach(rawComment => {
                        parseITComment(rawComment)
                    })
                }
            })
            return comments;
        }
        catch(error) {
            console.log("[yt2009_error] comments parser error", error)
            return [];
        }

        // actually parse and send to the loop, saving a lil on idents
        function parseITComment(rawComment) {
            if(rawComment.commentThreadRenderer) {
                // parse
                let comment_path_short = rawComment.commentThreadRenderer
                                                   .comment.commentRenderer
                let authorUrl = comment_path_short.authorEndpoint.commandMetadata
                                                  .webCommandMetadata.url
                let commentContent = ""

                comment_path_short.contentText.runs.forEach(run => {
                    commentContent += run.text + "\n"
                })

                let pass = true;
                let future = constants.comments_remove_future_phrases

                if(comment_flags.includes("comments_remove_future")) {
                    future.forEach(futureYear => {
                        if(commentContent.toLowerCase().includes(futureYear)) {
                            pass = false;
                        }
                    })
                    if(commentContent.length >= 500) {
                        pass = false;
                    }

                    commentContent = commentContent.replace(
                        /\p{Other_Symbol}/gui, ""
                    )
                    commentContent = commentContent.split("🏻").join("")
                }

                let authorName = comment_path_short.authorText.simpleText
                if(comment_flags.includes("remove_username_space")) {
                    authorName = authorName.split(" ").join("")
                }
                if(comment_flags.includes("author_old_names")
                && authorUrl.includes("/user/")) {
                    authorName = authorUrl.split("/user/")[1]
                }
                if(!authorName) {authorName = "author"}
                if(authorName.startsWith("@")) {
                    authorName = authorName.replace("@", "")
                }

                if(!pass) return;

                // comment like count from yt
                let likeCount = false;
                if(comment_path_short.voteCount
                && comment_path_short.voteCount.simpleText) {
                    likeCount = comment_path_short.voteCount.simpleText
                    if(likeCount.includes("K")) {
                        likeCount = parseFloat(likeCount) * 1000
                    } else if(likeCount.includes("M")) {
                        likeCount = parseFloat(likeCount) * 1000000
                    }
                    likeCount = parseInt(likeCount)
                }

                comments.push({
                    "authorAvatar": comment_path_short
                                    .authorThumbnail.thumbnails[1].url,
                    "authorName": authorName,
                    "authorUrl": authorUrl,
                    "authorId": comment_path_short.authorEndpoint
                                .browseEndpoint.browseId,
                    "content": commentContent.split("\n\n").join("<br>"),
                    "time": comment_flags.includes("fake_comment_dates")
                            ? gen_fake_date()
                            : comment_path_short.publishedTimeText.runs[0].text,
                    "likes": likeCount,
                    "pinned": comment_path_short.pinnedCommentBadge ? true : false
                })
            } else if(rawComment.continuationItemRenderer) {
                // continuation token
                // (for even more comment awesomeness)
                comments.push({
                    "continuation": rawComment.continuationItemRenderer
                                              .continuationEndpoint
                                              .continuationCommand.token
                })
            }
        }
    },


    "search_parse": function(response) {
        let results = []
        let resultsToCallback = []
        let itemsPath = []
        if(response.appendContinuationItemsAction) {
            itemsPath = response.appendContinuationItemsAction
                            .continuationItems 
        } else {
            try {
                itemsPath = response.contents
                            .twoColumnSearchResultsRenderer
                            .primaryContents.sectionListRenderer
                            .contents
            }
            catch(error) {}
        }
        try {
            itemsPath.forEach(container => {
                // actual results
                if(container.itemSectionRenderer) {
                    container.itemSectionRenderer.contents.forEach(r => {
                        results.push(r)
                    })
                }

                // continuation token
                if(container.continuationItemRenderer) {
                    resultsToCallback.push({
                        "type": "continuation",
                        "token": container.continuationItemRenderer
                                .continuationEndpoint.continuationCommand
                                .token,
                        "endpoint": container.continuationItemRenderer
                                    .continuationEndpoint.commandMetadata
                                    .webCommandMetadata.apiUrl
                    })
                }
            })
        }
        catch(error) {
            console.log(error)
            return [];
        }

        // est result count
        if(response.estimatedResults) {
            resultsToCallback.push({
                "type": "metadata",
                "resultCount": parseInt(response.estimatedResults)
            })    
        }
        
        results.forEach(result => {
            // video result
            if(result.videoRenderer) {
                result = result.videoRenderer
                let uploadDate = ""
                try {
                    uploadDate = this.backportDate(
						result.publishedTimeText.simpleText
					)
                }
                catch(error) {}
                let description = ""
                try {
                    result.detailedMetadataSnippets[0]
                    .snippetText.runs.forEach(run => {
                        description += run.text
                    })
                }
                catch(error) {}
                try {
                    let author_url = "";
                    try {
                        author_url = result.ownerText.runs[0]
                                     .navigationEndpoint.browseEndpoint
                                     .canonicalBaseUrl;
                    }
                    catch(error) {
                        author_url = "/channel/" + JSON.stringify(
                            result.ownerText.runs[0].navigationEndpoint
                        ).split(`browseId":"`)[1].split(`"`)[0]
                    }

                    // check for author urls
                    let userHandle = false
                    if(author_url.startsWith("/@")) {
                        userHandle = author_url.replace("/@", "")
                    }

                    if(!author_url.startsWith("/channel")
                    && !author_url.startsWith("/user")
                    && !author_url.startsWith("/c/")) {
                        author_url = "/channel/" + result.ownerText.runs[0]
                                                    .navigationEndpoint
                                                    .browseEndpoint.browseId
                    }

                    let verified = false;
                    let artist = false;
                    if(result.ownerBadges) {
                        result.ownerBadges.forEach(badge => {
                            if(badge.metadataBadgeRenderer
                            && badge.metadataBadgeRenderer.style
                            == "BADGE_STYLE_TYPE_VERIFIED") {
                                verified = true;
                            } else if(badge.metadataBadgeRenderer
                            && badge.metadataBadgeRenderer.style
                            == "BADGE_STYLE_TYPE_VERIFIED_ARTIST") {
                                artist = true;
                            }
                        })
                    }

                    let live = false;
                    if(result.badges) {
                        result.badges.forEach(badge => {
                            if(badge.metadataBadgeRenderer
                            && badge.metadataBadgeRenderer.style
                            == "BADGE_STYLE_TYPE_LIVE_NOW") {
                                live = true;
                            }
                        })
                    }

                    let time = ""
                    let viewCount = ""
                    if(result.viewCountText
                    && result.viewCountText.simpleText) {
                        viewCount = result.viewCountText.simpleText
                    }

                    if(result.lengthText && result.lengthText.simpleText) {
                        time = result.lengthText.simpleText
                    }

                    let resultType = (live && !time ? "live-video" : "video")

                    if(resultType == "live-video") {
                        time = "LIVE"
                        try {viewCount = result.viewCountText.runs[0].text + " views"}
                        catch(error){}
                        uploadDate = ""
                    }

                    // add video
                    resultsToCallback.push({
                        "type": resultType,
                        "id": result.videoId,
                        "title": result.title.runs[0].text,
                        "views": viewCount,
                        "thumbnail": "http://i.ytimg.com/vi/"
                                    + result.videoId
                                    + "/hqdefault.jpg",
                        "description": description,
                        "time": time,
                        "author_name": result.ownerText.runs[0].text,
                        "author_url": author_url,
                        "author_handle": userHandle,
                        "upload": uploadDate,
                        "verified": verified,
                        "artist": artist
                    })
                }
                catch(error) {
                    console.log(error)
                }
            }
            // channel result
            else if(result.channelRenderer) {
                result = result.channelRenderer
                let channelUrl = result.navigationEndpoint
                                .browseEndpoint.canonicalBaseUrl;
                if(!channelUrl.startsWith("/user/")
                && !channelUrl.startsWith("/c/")
                && !channelUrl.startsWith("/channel/")) {
                    channelUrl = "/channel/" + result.channelId
                }
                let subCount = "0 subscribers"
                if(result.subscriberCountText
                && result.subscriberCountText.simpleText
                && result.subscriberCountText.simpleText.includes("subscriber")) {
                    subCount = result.subscriberCountText.simpleText
                } else if(result.videoCountText
                && result.videoCountText.simpleText
                && result.videoCountText.simpleText.includes("subscriber")) {
                    subCount = result.videoCountText.simpleText
                }
                resultsToCallback.push({
                    "type": "channel",
                    "name": result.title.simpleText,
                    "avatar": this.saveAvatar(
                                result.thumbnail.thumbnails[0].url
                            ),
                    "subscribers": subCount,
                    "url": channelUrl
                })
            }
            // playlist result
            else if(result.playlistRenderer) {
                result = result.playlistRenderer
                let videoList = []
                let a = false
                if(result.videos) {
                    result.videos.forEach(previewVideo => {
                        if(!previewVideo.childVideoRenderer) return;
                        previewVideo = previewVideo.childVideoRenderer
                        videoList.push({
                            "type": "playlist-video",
                            "length": previewVideo.lengthText.simpleText,
                            "title": previewVideo.title.simpleText,
                            "id": previewVideo.videoId
                        })
                    })
                } else {
                    try {
                        a = result.thumbnailRenderer.playlistCustomThumbnailRenderer
                        .thumbnail.thumbnails[0].url
                    }
                    catch(error) {}
                }
                resultsToCallback.push({
                    "type": "playlist",
                    "id": result.playlistId,
                    "name": result.title.simpleText,
                    "videoCount": result.videoCount,
                    "videos": videoList,
                    a
                })
            }
            // playlist but who hurt you my poor boy..
            else if(result.lockupViewModel
            && result.lockupViewModel.contentType == "LOCKUP_CONTENT_TYPE_PLAYLIST") {
                result = result.lockupViewModel
                let vCount = 0;
                try {
                    let wtf = result.contentImage.collectionThumbnailViewModel
                    .primaryThumbnail.thumbnailViewModel.overlays[0]
                    .thumbnailOverlayBadgeViewModel.thumbnailBadges[0]
                    .thumbnailBadgeViewModel.text;
                    vCount = this.bareCount(wtf).toString()
                    if(wtf == "Mix") {
                        vCount = "50+"
                    }
                }
                catch(error) {}
                let videoList = []
                let m = result.metadata.lockupMetadataViewModel
                try {
                    let vm = m.metadata.contentMetadataViewModel
                    let d = " · ";
                    vm.metadataRows.forEach(n => {
                        try {
                            n = n.metadataParts[0].text
                            let watch = n.commandRuns[0].onTap.innertubeCommand
                                        .watchEndpoint;
                            videoList.push({
                                "type": "playlist-video",
                                "id": watch.videoId,
                                "title": n.content.split(d)[0],
                                "length": n.content.split(d)[1]
                            })
                        }
                        catch(error) {}
                    })
                }
                catch(error) {console.log("lockupviewmodel:",error)}
                resultsToCallback.push({
                    "type": "playlist",
                    "id": result.contentId,
                    "name": m.title.content,
                    "videoCount": vCount,
                    "videos": videoList
                })
            }
        })

        return resultsToCallback;
    },


    "countBreakup": function(count) {
        count = count.toString();
        count = count.split("")
                .reverse()
                .join("")
                .match(/.{1,3}/g)
                .reverse()
        
        let i = 0;
        count.forEach(c => {
            count[i] = c.split("").reverse().join("")
            i++;
        })

        count = count.join(",")

        return count;
    },


    "genFakeDate": function(index) {
        // for WHATEVER STUPID reason this doesn't work properly
        // without the if statement
        // when index is set to 0. SO I HAVE TO DO THISSSS
        // WTF JS
        if(index == 0) {
            return "1 day ago"
        }
        return [
            "1 day ago",
            "1 week ago",
            "2 weeks ago",
            "1 month ago",
            "3 months ago",
            "4 months ago",
            "7 months ago",
            "9 months ago",
            "10 months ago",
            "11 months ago",
            "1 year ago"
        ][index || Math.floor(Math.random() * 11)]
        || "5 months ago";
    },

    
    "genAbsoluteFakeDate": function(ogDate) {
        if(ogDate) {
            let year = ogDate.split(", ")[1]
            return ogDate.replace(year, "2009")
        }
        let months = ["Jan", "Feb", "Mar",
                      "Apr", "May", "Jun",
                      "Jul", "Aug", "Sep", 
                      "Oct", "Nov", "Dec"]
        let month = months[Math.floor(Math.random() * 12)] || "Feb"
        let day = Math.floor(Math.random() * 26) + 1
        return `${month} ${day}, 2009`
    },

    
    "markupDescription": function(description, useRedir) {
        let descriptionMarkedup = ``
        description.split("<br>").forEach(part => {
            part.split(" ").forEach(word => {
                if(word.startsWith("http://")
                || word.startsWith("https://")) {
                    let displayWord = (
                        word.length > 40
                        ? word.substring(0, 40) + "..." 
                        : word
                    )
                    if(useRedir && word.includes("//www.youtube.com/")) {
                        word = word.replace("http://www.youtube.com", "")
                        word = word.replace("https://www.youtube.com", "")
                    } else if(useRedir && word.includes("//youtu.be")) {
                        word = word.replace("http://youtu.be", "")
                        word = word.replace("https://youtu.be", "")
                    } else if(useRedir && word.includes("//youtube.com")) {
                        word = word.replace("http://youtube.com", "")
                        word = word.replace("https://youtube.com", "")
                    }
                    descriptionMarkedup += 
                    "<a href=\"" + word + "\" target=\"_blank\">"
                    + displayWord + "</a>"
                } else {
                    descriptionMarkedup += `${word} `
                }
            })
            descriptionMarkedup += "<br>"
        })
        return descriptionMarkedup;
    },


    "saveAvatar": function(link, banner, forceUpdate) {
        if(link.startsWith("//")) {
            link = link.replace("//", "https://")
        }
        let fname = link.split("/")[link.split("/").length - 1].split("?")[0]
        if(banner) {
            fname = banner + "_banner"
        }
        fname = fname.replace(".png", "")
         if(!fs.existsSync(`../assets/${fname}.png`) || forceUpdate) {
            fetch(link.replace("ggpht.com", "googleusercontent.com"), {
                "headers": constants.headers
            }).then(r => {
                r.buffer().then(buffer => {
                    fs.writeFile(`../assets/${fname}.png`, buffer, () => {})
                })
            }).catch(e => {
                fetch(link, {
                    "headers": constants.headers
                }).then(r => {
                    r.buffer().then(buffer => {
                        fs.writeFile(`../assets/${fname}.png`, buffer, () => {})
                    })
                }).catch(e => {})
            })
        }

        return `/assets/${fname}.png`
    },

    "get_dominant_color": function(banner, callback, cropSide) {
        let banner_fname = banner.split("/")[banner.split("/").length - 1]
        if(!fs.existsSync(`../assets/${banner_fname}.png`)) {
            fetch(banner, {
                "headers": constants.headers
            }).then(r => {r.buffer().then(buffer => {
                fs.writeFile(`../assets/${banner_fname}.png`, buffer, () => {
                    execDominantColor()
                })
            })})
        } else {
            execDominantColor()
        }

        function execDominantColor() {
            dominant_color(`${__dirname}/../assets/${banner_fname}.png`,
            (color) => {
                callback(color)
            }, 32, cropSide)
        }
    },

    "isAuthorized": function(req) {
        let tr = false;
        try {
            req.headers.cookie.split(";").forEach(cookie => {
                if(cookie.trimStart().startsWith("auth=")) {
                    let userToken = cookie.trimStart()
                                    .replace("auth=", "")
                    if(tokens.includes(userToken)
                    && !templocked_tokens.includes(userToken)) {
                        tr = true;
                    }
                    if(useTShare) {
                        require("./yt2009ts").add(req)
                    }
                    if(logged_tokens.includes(userToken)
                    || logged_tokens.includes("*")) {
                        fs.appendFileSync(
                            "./accessdata",
                            `[${userToken}, ${new Date().toUTCString()}, ${
                            req.ip.substring(0, 8)}...] ${req.originalUrl}\n`
                        )
                    }
                }
            })
        }
        catch(error) {}

        // embed endpoints
        let embed_endpoints_whitelist = [
            "/timedtext",
            "/exp_hd",
            "/get_480",
            "/json_annotations"
        ]
        if((req.headers["referrer"] || "").includes("embed/")
        && req.headers["is-embed"]) {
            embed_endpoints_whitelist.forEach(endpoint => {
                if(req.originalUrl.includes(endpoint)
                && !ip_embed_cmpl[this.getIP(req)]) {
                    tr = true;
                    if(!ip_embed_cmpl[this.getIP(req)]) {
                        ip_embed_cmpl[this.getIP(req)] = 1;
                        setTimeout(() => {
                            ip_embed_cmpl[this.getIP(req)] = 0;
                        }, 10000)
                    }
                }
            })
        }

        if(config.env == "dev"
        || (tokens.length == 1 && tokens[0] == "*")) {
            tr = true;
        }

        return tr;
    },


    "isTemplocked": function(req) {
        let tr = false;
        try {
            req.headers.cookie.split(";").forEach(cookie => {
                if(cookie.trimStart().startsWith("auth=")) {
                    let userToken = cookie.trimStart()
                                    .replace("auth=", "")
                    if(templocked_tokens.includes(userToken)) {
                        tr = true;
                    }
                }
            })
        }
        catch(error) {}

        return tr;
    },


    "get_used_token": function(req) {
        let tr = ""
        try {
            req.headers.cookie.split(";").forEach(cookie => {
                if(cookie.trimStart().startsWith("auth=")) {
                    tr = cookie.trimStart().replace("auth=", "")
                }
            })
        }
        catch(error) {}

        return tr;
    },

    
    "get_subscriptions": function(req) {
        let subList = ""
        let finalSubList = []
        try {
            req.headers.cookie.split(";").forEach(cookie => {
                if(cookie.trimStart().startsWith("sublist=")) {
                    subList = cookie.trimStart().replace("sublist=", "").split(":")
                }
            })
        }
        catch(error) {}

        if(typeof(subList) == "object") {
            subList.forEach(sub => {
                finalSubList.push(
                    {"url": decodeURIComponent(sub.split("&")[0]),
                    "name": decodeURIComponent(sub.split("&")[1])}
                )
            })
        }
        
        return finalSubList;
    },

    "firstUppercase": function(input) {
        var temp = input.split("");
        temp[0] = temp[0].toUpperCase();
        return temp.join("")
    },

    "custom_rating_round": function(input) {
        input = parseFloat(input);
        let working = []
        let rounds = [1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5]
        rounds.forEach(round => {
            if(input <= round) {
                working.push(round)
            }
        })

        if(JSON.stringify(working) == JSON.stringify(rounds) && input !== 1) {
            working = [0]
        }
        return working[0]
    },

    "asciify": function(username, dontRandom, rEmpty) {
        let r = username.replace(/[^a-zA-Z0-9]/g, "").trim()
        if(r.length == 0 && !dontRandom && !rEmpty) {
            // random username if we're left with no characters
            let randomUsername = ""
            let usernameCharacters = "qwertyuiopasdfghjklzxcvbnm".split("")
            while(randomUsername.length !== 8) {
                randomUsername += usernameCharacters
                                [Math.floor(Math.random() * 26)]
            }

            randomUsername += Math.floor(Math.random() * 90).toString()
            r = randomUsername;
        }

        if(dontRandom && r.length == 0 && !rEmpty) {
            r = username;
        }
        return r;
    },

    "channelUrlMarkup": function(originalUrl) {
        let url = ""
        switch(originalUrl.split("/")[1]) {
            case "user": {
                url = "user/" + originalUrl
                                .split("/")[2]
                                .split("/")[0]
                                .split("?")[0]
                break;
            }
            case "channel": {
                if(!originalUrl
                    .split("/")[2]
                    .split("?")[0]
                    .toLowerCase()
                    .startsWith("uc")) return;
                url = "channel/" + originalUrl
                                    .split("/")[2]
                                    .split("/")[0]
                                    .split("?")[0]
                break;
            }
            case "c": {
                url = "c/" + originalUrl
                            .split("/")[2]
                            .split("/")[0]
                            .split("?")[0]
                break;
            }
        }
        if(originalUrl.startsWith("/@")) {
            url = originalUrl
            .split("/")[1]
            .split("/")[0]
            .split("?")[0]
        }
        return url
    },

    "channelGetSectionByParam": function(browseId, param, callback) {
        fetch(`${hostname}/youtubei/v1/browse?prettyPrint=false`, {
            "headers": constants.headers,
            "referrer": "https://www.youtube.com/",
            "referrerPolicy": "strict-origin-when-cross-origin",
            "body": JSON.stringify({
                "context": constants.cached_innertube_context,
                "browseId": browseId,
                "params": param
            }),
            "method": "POST",
            "mode": "cors"
        }).then(r => {r.json().then(r => {
            callback(r)
        })})
    },

    "channelJumpTab": function(response, tabName) {
        let tr = {}
        response.contents.twoColumnBrowseResultsRenderer.tabs.forEach(tab => {
            if(tab.tabRenderer
            && tab.tabRenderer.title.toLowerCase() == tabName) {
                tr = tab.tabRenderer
            }
        })
        return tr;
    },

    "parseChannelsSections": function(sections, submenu) {
        let channels_list = {}

        // use submenu for section names
        try {
            submenu = submenu.channelSubMenuRenderer.contentTypeSubMenuItems
        }
        catch(error) {}

        // loop through sections
        sections.forEach(section => {
            let parsedSection = []
            try {
                let sectionContents = {}
                let sectionName = ""
                if(section.itemSectionRenderer.contents[0].shelfRenderer) {
                    sectionContents = section.itemSectionRenderer
                                             .contents[0].shelfRenderer
                                             .content.horizontalListRenderer
                                             .items
                    sectionName = section.itemSectionRenderer
                                         .contents[0].shelfRenderer.title
                                         .runs[0].text
                } else {
                    sectionContents = section.itemSectionRenderer.contents[0]
                                             .gridRenderer.items
                    sectionName = submenu[0].title
                }
                sectionContents.forEach(channel => {
                    if(channel.gridChannelRenderer) {
                        channel = channel.gridChannelRenderer
                    }
                    if(channel.title) {
                        parsedSection.push({
                            "name": channel.title.simpleText,
                            "avatar": channel.thumbnail.thumbnails[1].url,
                            "id": channel.channelId,
                            "url": channel.navigationEndpoint.browseEndpoint
                                                             .canonicalBaseUrl
                        })
                    }
                })
                channels_list[sectionName] = parsedSection
            }
            catch(error) {console.log(error)}
        })
        return channels_list;
    },

    "parseChannelPlaylists": function(section) {
        let parsedPlaylists = []
        if(section.gridRenderer) {
            section.gridRenderer.items.forEach(item => {
                if(item.lockupViewModel
                && item.lockupViewModel.contentType == "LOCKUP_CONTENT_TYPE_PLAYLIST") {
                    item = item.lockupViewModel
                    let videoId = item.rendererContext.commandContext.onTap
                                      .innertubeCommand.watchEndpoint.videoId;

                    // video count
                    let vcount = 0;
                    item.contentImage.collectionThumbnailViewModel
                    .primaryThumbnail.thumbnailViewModel.overlays.forEach(o => {
                        if(o.thumbnailOverlayBadgeViewModel) {
                            o = o.thumbnailOverlayBadgeViewModel;
                            let v = o.thumbnailBadges[0]
                                     .thumbnailBadgeViewModel.text;
                            vcount = this.bareCount(v).toString()
                        }
                    })

                    let title = item.metadata.lockupMetadataViewModel.title;
                    if(title.content) {title = title.content;}
                    let id = item.contentId;

                    parsedPlaylists.push({
                        "name": title,
                        "id": id,
                        "videos": vcount,
                        "thumbnail": "//i.ytimg.com/vi/"
                                     + videoId
                                     + "/hqdefault.jpg",
                    })
                }
                if(item.continuationItemRenderer) {
                    try {
                        parsedPlaylists.push({
                            "isContinuation": true,
                            "token": item.continuationItemRenderer
                                     .continuationEndpoint
                                     .continuationCommand.token
                        })
                    }
                    catch(error){}
                }
                if(item.gridPlaylistRenderer) {
                    item = item.gridPlaylistRenderer
                    let videoId = item.navigationEndpoint.watchEndpoint.videoId
                    parsedPlaylists.push({
                        "name": item.title.runs[0].text,
                        "id": item.playlistId,
                        "videos": parseInt(
                            item.videoCountShortText.simpleText
                        ),
                        "thumbnail": "//i.ytimg.com/vi/"
                                     + videoId
                                     + "/hqdefault.jpg",
                    })
                }
            })
        }
        return parsedPlaylists;
    },

    "createRgb": function(colors) {
        return `rgb(${
            Math.abs(colors[0])
        }, ${
            Math.abs(colors[1])
        }, ${
            Math.abs(colors[2])
        })`
    },

    "bareCount": function(input) {
        if(!input) {input = "0";}
        return parseInt(input.replace(/[^0-9]/g, ""))
    },

    /*
    ========
    flag handling for simpler things
    ========
    */
    "textFlags": function(input, flags, additionalInput) {
        let tr = input;
        if(flags.startsWith("undefined")) {
            flags = flags.replace("undefined", "")
        }
        flags = flags.split(";")
        flags.forEach(flag => {
            switch(flag) {
                case "remove_username_space": {
                    if(tr.includes(" ago")) return
                    tr = tr.split(" ").join("")
                    break;
                }
                case "username_asciify": {
                    if(tr.includes(" ago")) return
                    tr = this.asciify(tr, true, true)
                    break;
                }
                case "author_old_names": {
                    if(additionalInput
                    && additionalInput.startsWith("user/")) {
                        tr = additionalInput.split("user/")[1]
                    }
                    break;
                }
            }
        })
        return this.xss(tr);
    },

    "viewFlags": function(input, flags, additionalInput) {
        let tr = input;
        if(flags.startsWith("undefined")) {
            flags = flags.replace("undefined", "")
        }
        flags = flags.split(";")
        flags.forEach(flag => {
            switch(flag) {
                case "realistic_view_count": {
                    let bareCount = this.bareCount(input)
                    if(bareCount >= 100000) {
                        let newCount = Math.floor(bareCount / 90)
                        tr = this.countBreakup(newCount) + " views"
                    }
                    break;
                }
            }
        })
        return tr;
    },

    "fakeAvatarFlags": function(input, flags, additionalInput) {
        let tr = input;
        if(flags.startsWith("undefined")) {
            flags = flags.replace("undefined", "")
        }
        flags = flags.split(";")
        flags.forEach(flag => {
            switch(flag) {
                case "fake_avatar":
                case "fake_avataralways": {
                    tr = "/assets/site-assets/default.png"
                    break;
                }
            }
        })
        return tr;
    },

    "estRating": function(views) {
        let power = 15;
        let tr = 0;
        if(this.bareCount(views) >= 100000) {
            power = 150;
        }
        tr = Math.floor(this.bareCount(views) / power)
        return tr;
    },

    "addFakeCookie": function(req) {
        if(!req.headers.cookie) {
            req.headers.cookie = ""
        }
        return req;
    },

    "xss": function(input) {
        return input.split("<").join("&lt;")
                    .split(">").join("&gt;")
    },

    "saveMp4": function(id, callback, extended) {
        this.saveMp4_android(id, (() => {
            callback(`../assets/${id}`)
        }))
    },

    "testF18": function(url, callback) {
        const newHeaders = JSON.parse(JSON.stringify(androidHeaders));
        newHeaders.headers.range = `bytes=0-1`;
        let failCount = 0;
        function testFetch() {
            fetch(url, newHeaders).catch(err => {
                failCount++
                if(failCount > downloadRetryMax) {
                    devlog(`f18 failed too many times! will retry adaptive`)
                    callback(false)
                    return;
                } else {
                    devlog(`testf18 network fail! ${failCount}/${downloadRetryMax}`)
                    testFetch()
                }
            }).then(r => {
                if(!r || !r.status) return;
                failCount = 0;
                callback(r.status !== 403)
            })
        }
        testFetch()
    },

    "saveMp4_android": function(id, callback, existingPlayer, quality, replayerCount) {
        let testF18 = this.testF18;
        let downloadInParts_file = this.downloadInParts_file;
        let funcRef = this.saveMp4_android;

        if(!quality) {
            quality = "360p"
        }

        let fname = `${id}-${quality}`
        if(quality == "360p") {
            fname = id;
        }
        
        function parseResponse(r, fname) {
            // parse formats
            if(!r.streamingData) {
                callback(false)
                yt2009exports.updateFileDownload(fname, 2)
                return;
            }
			let downloadingPrivateVideo = (
				r.videoDetails
			 && r.videoDetails.isPrivate
			);
            let qualities = {}
            let h264DashAudioUrl;
            // prefer nondash formats
            // existingPlayer exists = re-called due to nonworking f18
            if(!existingPlayer) {
                r.streamingData.formats.forEach(q => {
                    q.dash = false;
                    qualities[q.qualityLabel] = q;
                })
            }
            // add h264 dash formats
            let audioFormats = []
            if(!r.streamingData.adaptiveFormats) {
                r.streamingData.adaptiveFormats = []
            }
            let sabrEnforced = false;
            r.streamingData.adaptiveFormats.forEach(q => {
                if(q.mimeType.includes("audio/mp4")) {
                    if(q.isOriginal !== null && q.isOriginal !== undefined
                    && q.isOriginal == true) {
                        audioFormats.push(q)
                    } else if(q.audioTrack && q.audioTrack.audioIsDefault
                    && (q.isOriginal == null || q.isOriginal == undefined
                    || q.isOriginal)) {
                        audioFormats.push(q)
                    } else if(!q.audioTrack) {
                        audioFormats.push(q)
                    }
                } else if(q.mimeType.includes("video/mp4")
                && q.mimeType.includes("avc")
                && !qualities[q.qualityLabel]) {
                    q.dash = true;
                    qualities[q.qualityLabel] = q;
                    if(!q.url) {
                        sabrEnforced = true;
                    }
                }
            })

            if(sabrEnforced
            && quality
            && (quality !== "360p"
            || (quality == "360p"
            && !(r.streamingData
            && r.streamingData.formats
            && r.streamingData.formats[0]
            && r.streamingData.formats[0].url)))) {
                if(config.env == "dev") {
                    console.log(`[${id}] sabr enforced! using sabr downloader`)
                }
                yt2009exports.read().sabrMirror.download(id, quality, (c) => {
                    if(c) {
                        callback(c.replace("/assets/", ""))
                    } else {
                        callback(false)
                    }
                    yt2009exports.extendWrite(
                        "verboseDownloadProgress", fname, "DONE"
                    )
                    yt2009exports.updateFileDownload(fname, 2)
                })
                return;
            }

            if(audioFormats.length > 0) {
                audioFormats = audioFormats.sort((a, b) => b.bitrate - a.bitrate)
            }
            let hasOriginalSeparation = !!(audioFormats.filter(s => {
                return s&&s.isOriginal
            })[0])
            if(hasOriginalSeparation) {
                // use only original audio for dash downloader
                audioFormats = audioFormats.filter(s => {
                    return s&&s.isOriginal
                })
            }
            if(audioFormats[0]) {
                h264DashAudioUrl = audioFormats[0].url
            }

            // check if dash audio is needed
            let downloadAudio = true;
            let audioDownloadDone = false;
            let videoDownloadDone = false;
            if(quality == "360p" && !qualities["360p"]) {
                for(let q in qualities) {
                    if(qualities[q].itag == 18) {quality = q;}
                }
            }
            if(qualities[quality] && !qualities[quality].dash && !existingPlayer) {
                downloadAudio = false;
            }

            let audioDownloadId = Math.floor(Math.random() * 5020435602)
            let audioFile = `../assets/${id}-audio-${audioDownloadId}.m4a`

            if(downloadAudio) {
                let c = yt2009exports.read().verboseDownloadProgress[fname]
                c.state = "DOWNLOADING"
                c.type = "DASH"
                yt2009exports.extendWrite(
                    "verboseDownloadProgress", fname, c
                )

                downloadInParts_file(
                    h264DashAudioUrl,
                    audioFile,
                    ((feedback) => {
                        if(feedback == "RETRY") {
                            if(replayerCount && replayerCount >= 3) {
                                console.log(`download failed too many times!!`)
                                console.log(`^^(403?)`)
                                callback(false)
                                return;
                            }
                            devlog("RETRY download audio")
                            let rp = replayerCount || 1
                            funcRef(id, (res => {
                                callback(result)
                            }), false, quality, rp)
                            return;
                        }
                        audioDownloadDone = true;
                        if(audioDownloadDone && videoDownloadDone) {
                            onFormatsDone()
                        }
                    }),
                    fname
                )
            } else {
                testF18(qualities[quality].url, (working) => {
                    if(working) {
                        let c = yt2009exports.read().verboseDownloadProgress[fname]
                        c.state = "DOWNLOADING"
                        c.type = "NONDASH"
                        yt2009exports.extendWrite(
                            "verboseDownloadProgress", fname, c
                        )
                        downloadInParts_file(
                            qualities[quality].url,
                            "../assets/" + fname + ".mp4",
                            ((feedback) => {
                                callback(`${fname}.mp4`)
								if(downloadingPrivateVideo) {
									yt2009exports.extendWrite(
										"players", id, null
									)
								}
                                yt2009exports.updateFileDownload(`${fname}`, 2)
                            }),
                            fname
                        )
                    } else {
                        funcRef(id, callback, r, quality)
                    }
                })
                return;
            }

            // download video if quality requirement satisfied
            // override 1080 with 720 for exp_hd, other patchups for qualities
            if(!qualities["1080p"] && quality == "1080p") {
                quality = "720p"
                fs.writeFileSync("../assets/" + id + "-1080p.mp4", "")
            }
            if(!qualities[quality] && qualities[quality + "60"]) {
                quality = quality + "60"
            }
            if(!qualities[quality] && qualities[quality + "50"]) {
                quality = quality + "50"
            }
            if(!qualities[quality] && quality == "360p") {
                let qlist = []
                for(let q in qualities) {
                    qlist.push(q)
                }
                quality = qlist[0];
            }
            if(!qualities[quality]) {
                callback(false)
                yt2009exports.updateFileDownload(fname, 2)
                return;
            }

            if(qualities[quality].url) {
                downloadInParts_file(
                    qualities[quality].url,
                    "../assets/" + id + "-temp-" + quality + ".mp4",
                    ((feedback) => {
                        if(feedback == "RETRY") {
                            devlog("adaptive 403")
                        }
                        videoDownloadDone = true;
                        if(audioDownloadDone || !downloadAudio) {
                            onFormatsDone()
                        }
                    }),
                    fname
                )
            }

            // merge formats once both are ready
            function onFormatsDone() {
                if(!downloadAudio) {
                    audioFile = "../assets/" + id + ".mp4"
                }
                let videoPath = "../assets/" + id + "-temp-" + quality + ".mp4"

                if(yt2009exports.read().verboseDownloadProgress[fname]) {
                    let c = yt2009exports.read().verboseDownloadProgress[fname]
                    c.state = "MERGE_STARTED"
                    try {
                        c.videoFileSize = fs.statSync(videoPath).size;
                        c.audioFileSize = fs.statSync(audioFile).size;
                    }
                    catch(error) {}
                    yt2009exports.extendWrite(
                        "verboseDownloadProgress", fname, c
                    )
                }

                let cmd = [
                    "ffmpeg",
                    `-y -i "${__dirname}/${videoPath}"`,
                    `-i "${__dirname}/${audioFile}"`,
                    `-c:v copy -c:a copy`,
                    `-map 0:v -map 1:a`,
                    `-movflags +faststart`,
                    `"${__dirname}/../assets/${fname}.mp4"`
                ].join(" ")

                require("child_process").exec(cmd, (e, so) => {
                    if(e) {callback(false);return;}
                    callback(`${fname}.mp4`)

                    if(yt2009exports.read().verboseDownloadProgress[fname]) {
                        let c = yt2009exports.read().verboseDownloadProgress[fname]
                        c.state = "DONE"
                        try {
                            c.videoFileSize = fs.statSync(videoPath).size;
                            c.audioFileSize = fs.statSync(audioPath).size;
                        }
                        catch(error) {}
                        yt2009exports.extendWrite(
                            "verboseDownloadProgress", fname, c
                        )
                    }

                    setTimeout(() => {
                        // delete temp assets
                        try {
                            if(!audioFile.includes(".mp4")) {
                                fs.unlinkSync(`${__dirname}/${audioFile}`)
                            }
                            fs.unlinkSync(`${__dirname}/${videoPath}`)
                        }
                        catch(error) {
                            console.log(error)
                            console.log("\n\n^^^ this will not affect usability")
                            console.log("^^^ no need to report")
                        }
                    }, 10000)
                    yt2009exports.updateFileDownload(fname, 2)
                })
            }
        }

        if(existingPlayer) {
            parseResponse(existingPlayer, fname)
            return;
        }

        if(yt2009exports.getStatus(fname)) {
            yt2009exports.waitForStatusChange(fname, () => {
                callback(`${fname}.mp4`)
            })
            return;
        }

        yt2009exports.updateFileDownload(fname, 1)
        yt2009exports.extendWrite(
            "verboseDownloadProgress", fname, {"state": "STARTED"}
        )

        if(yt2009exports.read().players[id]
        && !yt2009exports.read().players[id].turbochargePartial) {
            devlog(`using cached streamingdata for ${id} download`)
            parseResponse(yt2009exports.read().players[id], fname)
            return;
        }

        let rHeaders = {
            "priority": "u=0, i",
            "accept-encoding": "",
            "user-agent": androidHeaders.headers["user-agent"]
        }
        if(yt2009signin.needed() && yt2009signin.getData().yAuth) {
            let d = yt2009signin.getData().yAuth
            rHeaders.Authorization = `Bearer ${d}`
        }
        if(yt2009exports.read().visitor) {
            rHeaders["x-goog-visitor-id"] = yt2009exports.read().visitor
        }

        if(config.wyjeba_typu_onesie
        || yt2009exports.read().session_use_onesie) {
            this.wyjebaTypuOnesie(id, (data) => {
                parseResponse(data, fname)
            })
            return;
        }

        const formatRequestMode = "json"
        //(!this.isUnsupportedNode() ? "protobuf" : "json")

        if(formatRequestMode == "protobuf") {
            rHeaders["content-type"] = "application/x-protobuf"
            rHeaders["x-goog-api-format-version"] = "2"
            this.craftPlayerProto(id, (pbmsg) => {
                fetch("https://youtubei.googleapis.com/youtubei/v1/player", {
                    "headers": rHeaders,
                    "method": "POST",
                    "body": pbmsg,
                    "agent": this.createFetchAgent()
                }).then(r => {r.buffer().then(b => {
                    parseResponse(this.protoportPlayer(b), fname)
                })})
            })
            return;
        }

        this.pullBarePlayer(id, (r) => {
            parseResponse(r, fname)
        }, {"tryOldVersion": true})
    },

    "pullBarePlayer": function(id, callback, extraSettings) {
        if(config.wyjeba_typu_onesie
        || yt2009exports.read().session_use_onesie) {
            this.wyjebaTypuOnesie(id, (data) => {
                callback(data)
            }, extraSettings)
            return;
        }
        let VERSION = "21.16"
        let VERSION_FULL = "21.16.256"
        if(extraSettings && extraSettings.tryOldVersion) {
            // last for non-sabr downloads
            VERSION = "20.40"
            VERSION_FULL = "20.40.00"
        }
        let rHeaders = JSON.parse(JSON.stringify(constants.headers))
        rHeaders["cookie"] = null;
        delete rHeaders["cookie"]
        rHeaders["user-agent"] = "com.google.android.youtube/"
                               + VERSION_FULL
                               + " (Linux; U; Android 14) gzip"
        if(yt2009exports.read().visitor) {
            rHeaders["X-Goog-Visitor-Id"] = yt2009exports.read().visitor
        }
        if(yt2009signin.needed() && yt2009signin.getData().yAuth) {
            let d = yt2009signin.getData().yAuth
            rHeaders.Authorization = `Bearer ${d}`
        }
        let potBase64 = null;
        if(yt2009exports.read().potBytes && yt2009exports.read().potKey) {
            let pb = require("./proto/android_pot_pb")
            let potMsg = new pb.potResult()
            potMsg.setData(yt2009exports.read().potBytes)
            potMsg.setToken(yt2009exports.read().potKey)
            let potWrap = new pb.wrapper()
            potWrap.setData(potMsg)
            potBase64 = this.base64toUrl(
                Buffer.from(potWrap.serializeBinary()).toString("base64")
            );
        }
        let client = {
            "hl": "en",
            "clientName": "ANDROID",
            "clientVersion": VERSION,
            "deviceMake": "Google",
            "deviceModel": "Android SDK built for x86",
            "deviceCodename": "ranchu;",
            "osName": "Android",
            "osVersion": "14",
            "gl": "US",
            "timeZone": "Europe/Warsaw",
            "screenDensityFloat": 1,
            "screenHeightPoints": 2160,
            "screenPixelDensity": 1,
            "screenWidthPoints": 3840,
            "utcOffsetMinutes": 60
        }
        if(extraSettings && extraSettings.highEndDevice) {
            client.deviceMake = "Google"
            client.deviceModel = "Pixel 9"
            client.deviceCodename = "tegu"
        }
        let receivedPlayerResponse = false;
        let reconstructFromUstreamer = this.reconstructFromUstreamer;
        let markOriginalAudioFormats = this.markOriginalAudioFormats;
        let usingD = (yt2009exports.read().d || client.clientName == "105")
        function processPlayerResponse(r) {
            if(receivedPlayerResponse) return;
            receivedPlayerResponse = true;
            try {
                if(r.playabilityStatus
                && r.playabilityStatus.status == "LOGIN_REQUIRED"
                && r.playabilityStatus.reason
                && r.playabilityStatus.reason.includes("inappropriate")
                && client.clientName !== "105") {
                    client.clientName = "105"
                    client.clientVersion = "17.22"
                    receivedPlayerResponse = false;
                    usingD = true;
                    requestPlayer()
                    return;
                }
                if(r.responseContext && r.responseContext.visitorData) {
                    let visitor = r.responseContext.visitorData
                    devlog("received upgraded ANDROID visitor: " + visitor)
                    yt2009exports.writeData("visitor", visitor)
                    if(!yt2009exports.read().potgenTemporarilyTakenover
                    && !yt2009signin.needed()) {
                        yt2009pot.generatePo(visitor, (data) => {
                            yt2009exports.writeData(
                                "potBytes", data.encryptData
                            )
                            yt2009exports.writeData(
                                "potKey", data.backup
                            )
                        }, true)
                    }
                }
                if(r.adaptiveToReconstruct) {
                    devlog("reconstruct start " + Date.now())
                    r.streamingData.adaptiveFormats = reconstructFromUstreamer(
                        r.playerConfig.mediaCommonConfig
                         .mediaUstreamerRequestConfig
                         .videoPlaybackUstreamerConfig
                    )
                    devlog("reco complete " + Date.now())
                }
                if(r.streamingData
                && usingD) {
                    r.streamingData.serverAbrStreamingUrl = null;
                    r.streamingData.isD = true;
                }
                if(!r.streamingData || !r.streamingData.adaptiveFormats) {
                    callback(r)
                    return;
                }
                r = markOriginalAudioFormats(r)
            }
            catch(error) {console.log(error)}
            callback(r);
        }
        let createFetchAgent = this.createFetchAgent
        if(yt2009exports.read().d) {
            playerParams = yt2009exports.read().dkey
        }
        let fullBody = {
            "context": {
                "client": client
            },
            "videoId": id,
            "racyCheckOk": true,
            "contentCheckOk": true,
            "params": playerParams,
            "serviceIntegrityDimensions": {
                "poToken": potBase64
            }
        }
        function requestPlayer(isRetry) {
            if(extraSettings && extraSettings.perfMode
            && !isRetry) {
                // turbocharge: save around 15ms per received response
                // by requesting only required parts
                let isBlocked = false;
                let pullId = false;
                if(extraSettings.turbochargeSession) {
                    pullId = extraSettings.turbochargeSession + "/" + id
                    if(turbochargeProcessPulls[pullId]) {
                        isBlocked = true;
                        devlog("pull blocked callback waiting")
                        turbochargeProcessPulls[pullId].push(function(d) {
                            processPlayerResponse(d)
                            return;
                        })
                    } else {
                        turbochargeProcessPulls[pullId] = []
                    }
                }
                if(isBlocked) return;
                rHeaders["host"] = "youtubei.googleapis.com"
                rHeaders["referer"] = "https://www.youtube.com/watch?v=" + id
                rHeaders["referer-policy"] = "origin-when-cross-origin"
                rHeaders["mode"] = "cors"
                rHeaders["accept-encoding"] = ""
                let fields = [
                    "streamingData.serverAbrStreamingUrl",
                    "responseContext.visitorData",
                    "playabilityStatus.status",
                    "playabilityStatus.reason",
                    "videoDetails",
                    "playerConfig.mediaCommonConfig.mediaUstreamerRequestConfig",
                    "captions.playerCaptionsTracklistRenderer.captionTracks",
                    "storyboards"
                ].join(",")
                if(usingD) {
                    fields += ",streamingData.adaptiveFormats"
                }
                let url = [
                    "/youtubei/v1/player",
                    "?prettyPrint=false",
                    "&fields=" + fields
                ]
                let preq = https.request({
                    "host": yt2009exports.read().youtubeIp,
                    "port": 443,
                    "servername": "youtubei.googleapis.com",
                    "headers": rHeaders,
                    "method": "POST",
                    "path": url.join(""),
                    "agent": createFetchAgent()
                }, (pres) => {
                    let data = Buffer.from("")
                    pres.on("data", (d) => {
                        data = Buffer.concat([data, d])
                    });
                    pres.on("end", () => {
                        if(pres.headers["content-encoding"]
                        && pres.headers["content-encoding"].includes("gzip")) {
                            data = zlib.gunzipSync(data)
                        }
                        let d = JSON.parse(data.toString())
                        d.turbochargePartial = true;
                        if(!usingD) {
                            d.adaptiveToReconstruct = true;
                        }
                        let waitCallback = false;
                        function callbackToWaiters() {
                            if(waitCallback) return true;
                            if(pullId && turbochargeProcessPulls[pullId]) {
                                devlog("callbacktowaiters success")
                                turbochargeProcessPulls[pullId].forEach(c => {
                                    c(d)
                                })
                                waitCallback = true;
                                turbochargeProcessPulls[pullId] = null;
                                delete turbochargeProcessPulls[pullId]
                            }
                        }
                        if(!turbochargeProcessPulls[pullId]) {
                            // maybe player too fast, check for 1s
                            // if pending player to avoid requesting twice
                            let l = 0;
                            let x = setInterval(() => {
                                callbackToWaiters()
                                if(waitCallback) {
                                    clearInterval(x)
                                    return;
                                }
                                l++
                                if(l >= 100) {
                                    // no
                                    clearInterval(x)
                                }
                            }, 10)
                        } else {
                            callbackToWaiters()
                        }
                        processPlayerResponse(d)
                    })
                });
                preq.write(JSON.stringify(fullBody))
                preq.end();
                return;
            }
            fetch(hostname + "/youtubei/v1/player?prettyPrint=false", {
                "headers": rHeaders,
                "referrer": "https://www.youtube.com/watch?v=" + id,
                "referrerPolicy": "origin-when-cross-origin",
                "body": JSON.stringify(fullBody),
                "method": "POST",
                "mode": "cors",
                "agent": createFetchAgent()
            }).then(r => {
                if(r.status >= 400
                && extraSettings
                && extraSettings.tryOldVersion) {
                    // old version dead
                    // retry with current
                    extraSettings.tryOldVersion = false;
                    client.clientVersion = "21.16"
                    rHeaders["user-agent"] = androidHeaders.headers["user-agent"]
                    requestPlayer()
                    return;
                }
                r.json().then(r => {
                    processPlayerResponse(r)
                })
            })
        }

        this.getYtConfig((c) => {
            try {
                rHeaders["x-youtube-hot-hash-data"] = c.hotHashData || ""
                rHeaders["x-youtube-cold-hash-data"] = c.coldHashData || ""
            }
            catch(error){}
            requestPlayer();
            setTimeout(() => {
                if(!receivedPlayerResponse
                && !(extraSettings && extraSettings.tryOldVersion)) {
                    devlog("exceeding /player time, retrying")
                    requestPlayer(true);
                }
            }, 500)
        })
    },

    "downloadInParts_file": function(url, out, callback, metadata) {
        let partSize = 0;
        let partNumber = 0;
        let startB = 0;
        function adjustPartsize() {
            switch(partNumber) {
                case 0: {
                    partSize = 65535 + Math.floor(Math.random() * 20000)
                }
                case 1: {
                    partSize = 90000 + Math.floor(Math.random() * 40000)
                }
                case 2: {
                    partSize = 300000 + Math.floor(Math.random() * 100000)
                }
                case 3: {
                    partSize = 700000 + Math.floor(Math.random() * 200000)
                }
                case 4: {
                    partSize = 1000000 + Math.floor(Math.random() * 300000)
                }
                default: {
                    partSize = 1600000 + Math.floor(Math.random() * 300000)
                }
            }
        }
        const stream = fs.createWriteStream(out, {flags: "w"});
        let lastPartFailCount = 0;
        function fetchNextPart() {
            adjustPartsize()
            const newHeaders = JSON.parse(JSON.stringify(androidHeaders));
            newHeaders.headers.range = `bytes=${startB}-${startB + partSize}`;
            newHeaders.timeout = 40000
            fetch(url, newHeaders).catch(e => {
                lastPartFailCount++
                let failFriendly = `(${lastPartFailCount}/${downloadRetryMax})`
                if(lastPartFailCount > downloadRetryMax) {
                    devlog(`part ${startB}b failed too many times! rejecting`)
                    stream.end()
                    try {fs.unlinkSync(out)}catch(error){
                        try {fs.writeFileSync(out, "")}
                        catch(error){}
                    }
                    callback("RETRY")
                    return;
                }
                devlog(`part ${startB}b failed! retrying ${failFriendly}`)
                setTimeout(() => {
                    fetchNextPart()
                }, 500)
            }).then(r => {
                if(!r) return;
                lastPartFailCount = 0;
                if(r.status == 403) {
                    console.log(`googlevideo returned 403 while downloading!`)
                    console.log(`${url}/${startB}/${partSize}`)
                    console.log(`(if reporting, make sure to clear your IP!)`)
                    stream.end()
                    try {fs.unlinkSync(out)}catch(error){
                        try {fs.writeFileSync(out, "")}
                        catch(error){}
                    }
                    callback("RETRY")
                    return;
                }
                if(r.headers.get("content-range")
                && r.headers.get("content-range").includes("/")
                && metadata) {
                    let f = metadata
                    let cdata = yt2009exports.read().verboseDownloadProgress[f]
                    if(cdata) {
                        cdata.reportLength = r.headers.get("content-range")
                                                      .split("/")[1];
                        if(cdata.type == "NONDASH") {
                            cdata.downloaded = stream.bytesWritten
                        }
                        if(cdata.type == "DASH" && out.includes(".m4a")) {
                            cdata.dashAudioDownloaded = stream.bytesWritten
                            cdata.dashAudioLength = cdata.reportLength
                        } else if(cdata.type == "DASH" && out.includes(".mp4")) {
                            cdata.dashVideoDownloaded = stream.bytesWritten
                            cdata.dashVideoLength = cdata.reportLength
                        }
                        yt2009exports.extendWrite(
                            "verboseDownloadProgress", metadata, cdata
                        )
                    }
                }
                if (r.headers.get('Content-Length') === '0') {
                    stream.end();
                    if(metadata) {
                        let f = metadata
                        let cdata = yt2009exports.read().verboseDownloadProgress[f]
                        if(cdata && cdata.type && cdata.type == "NONDASH") {
                            cdata.state = "DONE"
                            yt2009exports.extendWrite(
                                "verboseDownloadProgress", f, cdata
                            )
                        }
                    }
                    return callback("ALRIGHT");
                }
                r.body.pipe(stream, { end: false });
                r.body.on('end', () => {
                    startB += partSize + 1
                    partNumber++
                    fetchNextPart();
                });
            })
        }
        fetchNextPart();
    },

    "relativeTimeCreate": function(baseString, language) {
        let relativeTimeRules = require("./language_data/language_engine")
                                .raw_language_data(language).relativeTimeRules
        if(!relativeTimeRules) {
            relativeTimeRules = require("./language_data/language_engine")
                                .raw_language_data("en").relativeTimeRules
        }

        baseString = this.backportDate(baseString)

        let timeValue = parseInt(baseString.split(" ")[0])
        
        let timeType = baseString.split(" ")[1].toLowerCase();
        if(!timeType.endsWith("s")) {
            timeType += "s"
        }

        // get time rule and apply it
        let timeRule = relativeTimeRules[timeType];
        let timeText = ""
        for(let rule in timeRule) {
            // just one value
            if(!rule.includes("-")
            && !rule.includes("+")
            && timeValue == rule) {
                timeText = timeRule[rule]
            }
            // range of values
            if(rule.includes("-")
            && timeValue >= parseInt(rule.split("-")[0])
            && timeValue <= parseInt(rule.split("-")[1])) {
                timeText = timeRule[rule]
            }
            // number and higher (+)
            if(rule.includes("+")&& parseInt(rule) <= timeValue) {
                timeText = timeRule[rule]
                break;
            }
        }

        // create relative time string
        let resultText = relativeTimeRules.prefix + timeValue
                        + " " + timeText + relativeTimeRules.suffix
        return resultText;
    },

    "backportDate": function(relativeTime) {
        if(!relativeTime) return "";
		if(relativeTime.includes("minute")
		|| relativeTime.includes("second")
		|| relativeTime.includes("hour")
		|| relativeTime.includes("day")
		|| relativeTime.includes("week")
		|| relativeTime.includes("month")
		|| relativeTime.includes("year")) return relativeTime;
		
		// backport new youtube relative dates (e.g. 3d ago)
		// to old format (3 days ago) -- may 2026
		let w1 = relativeTime.split(" ")[0]
		let timeValue = parseInt(w1)
		if(timeValue.toString() !== w1) {
			let timeType = w1.replace(/[0-9]/g, "")
			switch(timeType) {
                case "s": {
                    timeText = "seconds"
                    break;
                }
				case "m": {
					timeType = "minutes"
					break;
				}
				case "h": {
					timeType = "hours"
					break;
				}
				case "d": {
					timeType = "days"
					break;
				}
				case "w": {
					timeType = "weeks"
					break;
				}
				case "mo": {
					timeType = "months"
					break;
				}
				case "y": {
					timeType = "years"
					break;
				}
			}
			return timeValue + " " + timeType + " ago"
		}
		return relativeTime;
		
	},

    "playnavViewCount": function(views, language) {
        let lang = require("./language_data/language_engine")
                       .raw_language_data(language);

        return lang.playnav_viewcount_prefix
               + this.countBreakup(this.bareCount(views))
               + lang.playnav_viewcount_suffix;
    },

    "relativeToAbsoluteApprox": function(relativeTime) {
        relativeTime = relativeTime.replace("Streamed live", "").trim()
        relativeTime = relativeTime.replace("Streamed", "").trim()
        let current = new Date()
        let year = current.getFullYear()
        let month = current.getMonth()
        let day = current.getDate()
        let exact = false;

        relativeTime = this.backportDate(relativeTime)

        if(relativeTime.includes("year")) {
            year -= parseInt(relativeTime.split(" ")[0])
        } else if(relativeTime.includes("month")) {
            month -= parseInt(relativeTime.split(" ")[0])
            if(month < 1) {
                year--;
                month = current.getMonth()
            }
        } else if(relativeTime.includes("week")) {
            day -= (parseInt(relativeTime.split(" ")[0]) * 7)
            if(day < 1) {
                month--;
                day = current.getDate()
                if(month < 1) {
                    year--;
                    month = current.getMonth()
                }
            }
        } else if(relativeTime.includes("day")) {
            day -= parseInt(relativeTime.split(" ")[0])
            if(day < 1) {
                month--;
                day = current.getDate()
                if(month < 1) {
                    year--;
                    month = current.getMonth()
                }
            }
        } else if(relativeTime.includes("hour")) {
            let h = parseInt(relativeTime.split(" ")[0])
            current = new Date(current.getTime() - (1000 * 60 * 60 * h))
            exact = true;
        } else if(relativeTime.includes("minute")) {
            let m = parseInt(relativeTime.split(" ")[0])
            current = new Date(current.getTime() - (1000 * 60 * m))
            exact = true
        }

        return (exact ? current.toISOString() : `${year}-${month + 1}-${day}`)
    },

    "approxSubcount": function(count) {
        if(!count) return 0;
        let c = parseInt(count);
        if(count.toLowerCase().includes("k")) {
            c = c * 1000;
        }
        if(count.toLowerCase().includes("m")) {
            c = c * 1000000;
        }
        if(count.toLowerCase().includes("b")) {
            c = c * 1000000000;
        }
        return c;
    },

    "exp_related_keyword": function(tags, title) {
        if(!tags && !title) return "";

        // have video data, get related with exp_related
        let lookup_keyword = ""

        // tags
        tags.forEach(tag => {
            if(lookup_keyword.length < 9) {
                lookup_keyword += `${tag.toLowerCase()} `
            }
        })
        // first word from the title as backup
        if(lookup_keyword.length < 9) {
            lookup_keyword = title.split(" ")[0]
        }

        return lookup_keyword;
    },

    "descriptionDistill": function(description, req) {
        // description distill:
        // cleans the description from signs of being new
        const regexEmojis = new RegExp(/\p{Other_Symbol}/gui)
        const regexHashtags = new RegExp(/#.*$|#.*\n/gui)

        let distilledDescription = description
        // precondition
        let distill = false;
        let distillMode = "max"
        if(req.headers.cookie
        && (req.headers.cookie.includes("distill_description")
        || req.headers.cookie.includes("distill-description"))) {
            distill = true
            distillMode = req.headers.cookie.replace(/[_-]/g, "")
                             .split("distilldescription")[1]
                             .split(":")[0].split(";")[0]
            distillMode = distillMode.trim().toLowerCase()
            let allowedModes = ["poor", "moderate", "max"]
            if(!allowedModes.includes(distillMode)) {
                distillMode = "max";
            }
        }
        if(!distill) return description;

        // split the description into parts and check each one individually
        // lets us keep similar code for "max" filtering (removing whole lines)
        // and others
        let dParts = description.split("\n")
        let partIndex = 0;
        dParts.forEach(part => {
            if(distillMode == "max"
            && (regexEmojis.test(part)
            || regexHashtags.test(part)
            || wlist.test(part.toLowerCase()))) {
                part = "int_no_line"
            }

            if(regexEmojis.test(part)
            && distillMode !== "max") {
                part = part.replace(regexEmojis, "")
            }
            if(regexHashtags.test(part)
            && distillMode !== "max") {
                part = part.replace(regexHashtags, "")
            }
            if(distillMode == "moderate") {
                let splitWords = part.split(" ")
                splitWords.forEach(word => {
                    if(wlist.test(word.toLowerCase())) {
                        let i = splitWords.indexOf(word)
                        splitWords[i] = ""
                    }
                })
                part = splitWords.join(" ")
            }

            dParts[partIndex] = part;
            partIndex++
        })

        distilledDescription = dParts.join("\n")
        distilledDescription = distilledDescription.split("\n\n\n").join("\n")
        distilledDescription = distilledDescription
                               .split("int_no_line\n").join("")
                               .split("int_no_line").join("")
        while(distilledDescription.startsWith("\n")) {
            distilledDescription = distilledDescription.replace("\n", "")
        }

        return distilledDescription;

    },

    "unixToRelative": function(unix, customBaseUnix) {
        // unix time to relative
        let string = ""

        let timeDiff = ((customBaseUnix || Date.now()) - unix) / 1000
        if(timeDiff < 0 && customBaseUnix) {
            timeDiff = 2678400
        }
        if(timeDiff == 0) {
            timeDiff = 86400
        }
        let formats = [
            {"name": "seconds", v: timeDiff},
            {"name": "minutes", v: timeDiff / 60},
            {"name": "hours", v: timeDiff / 3600},
            {"name": "days", v: timeDiff / 86400},
            {"name": "weeks", v: timeDiff / 604800},
            {"name": "months", v: timeDiff / 2678400},
            {"name": "years", v: timeDiff / 28462400}
        ]
        formats.forEach(f => {
            if(f.v >= 1) {
                string = Math.floor(f.v) + " " + f.name + " ago"
            }
        })

        if(string.split(" ")[0] == "1") {
            let month = string.split(" ")[1]
            month = month.substring(0, month.length - 1)
            string = string.replace(string.split(" ")[1], month)
        }

        return string;
    },

    "fakeDatesModern": function(req, uploadDate) {
        if(req && req.headers && req.headers.cookie
        && !req.headers.cookie.includes("fake_dates")) {
            return uploadDate;
        }
        let date = Date.now()
        if(typeof(req) == "string") {
            date = req;
        } else if(req.headers
            && req.headers.cookie
            && req.headers.cookie.includes("fake_dates")
        ) {
            // fake date through the cookies
            date = req.headers.cookie
                   .split("fake_dates")[1]
                   .split(":")[0]
                   .split(";")[0]
        }
        if(typeof(req) == "string" && req.includes("fake_dates")) {
            // fake date through the cookies
            date = req.split("fake_dates")[1]
                   .split(":")[0]
                   .split(";")[0]
        }
        if(typeof(date) !== "number") {
            date = new Date(date).getTime()
        }
        if(uploadDate.includes("ago")) {
            uploadDate = this.relativeToAbsoluteApprox(uploadDate)
        }
        uploadDate = new Date(uploadDate).getTime()
        return this.unixToRelative(uploadDate, date)
    },
    "fakeDateSmall": function(index) {
        let predefined = [
            "3 minutes ago",
            "9 minutes ago",
            "17 minutes ago",
            "27 minutes ago",
            "31 minutes ago",
            "46 minutes ago",
            "51 minutes ago",
            "1 hour ago",
            "1 hour ago",
            "2 hours ago"
        ]
        let indexTime = predefined[index || 0]
        if(!indexTime) {
            indexTime = (Math.floor(Math.random() * 22) + 1) + " hours ago"
        }

        let numberVariation = parseInt(
            indexTime.split(" ")[0]) + Math.floor(Math.random() * 2
        )
        indexTime = numberVariation + " " + indexTime.split(" ")[1] + " ago"

        return indexTime
    },
    "fakeDatesScale": function(unixDates) {
        // find the difference between oldest and newest comment
        // and scale it down to a smaller difference
        let yearUnix = 1000 * 60 * 60 * 24 * 365
        let dates = []
        let iw = 0;
        unixDates.forEach(ct => {
            dates.push(unixDates[0] - (ct / unixDates[0]) * yearUnix)
        })
        let displayDates = []
        let tempI = 0;
        dates.forEach(d => {
            let date = this.unixToRelative(
                dates[tempI], dates[dates.length - 1]
            )
            if(date == undefined || date.startsWith("0")) {
                date = this.fakeDateSmall(10 - iw)
                iw++
            }
            displayDates.push(date)
            tempI++
        })
        displayDates.reverse()
        return displayDates
    },
    "latestCustomComments": function(limit) {
        let commentsA = []
        for(let i in syncComments) {
            syncComments[i].forEach(comment => {
                if(!comment.time) return;
                let commentObject = JSON.parse(JSON.stringify(comment))
                commentObject.video = i;
                let commentTime = this.unixToRelative(comment.time)
                commentObject.relativeTime = commentTime;
                if(commentObject.text.length == 0 || commentObject.csHide) return;
                commentsA.push(commentObject)
            })
        }
        commentsA = commentsA.sort((a, b) => b.time - a.time)
        commentsA = commentsA.slice(0, limit)
        return commentsA;
    },

    "dateFormat": function(date) {
        let temp = new Date(date)
        date = ["Jan", "Feb", "Mar", "Apr",
                    "May", "Jun", "Jul", "Aug",
                    "Sep", "Oct", "Nov", "Dec"][temp.getMonth()]
                    + " " + temp.getDate()
                    + ", " + temp.getFullYear()
        return date;
    },

    "distillTags": function(tags, req) {
        let distill = false
        if(req.headers.cookie
        && req.headers.cookie.includes("distill_tags")) {
            distill = true
        }
        if(!distill) return tags;
        tags = tags.join()
        let unduplicateKeywordList = []
        let oldKeywords = (tags || "").replace(/[^a-zA-Z0-9\,]/g, "").trim()
        oldKeywords.split(",").forEach(keyword => {
            if(keyword.length > 0
            && keyword.length < 11
            && unduplicateKeywordList.length < 8
            && !unduplicateKeywordList.includes(keyword.toLowerCase())) {
                unduplicateKeywordList.push(keyword.toLowerCase())
            }
        })
        if(unduplicateKeywordList.length == 0) {
            unduplicateKeywordList.push("-")
        }

        return unduplicateKeywordList;
    },
    
    "getThumbUrl": function(id, req) {
        if(typeof(req) == "string") {
            req = {
                "headers": {
                    "cookie": req
                }
            };
        }
        let file = "hqdefault.jpg"
        if(req.headers
        && req.headers.cookie
        && req.headers.cookie.includes("autogen_thumbnails")
        && !req.headers.cookie.includes("live_video")) {
            file = "1.jpg"
        }
        if(req.headers
        && req.headers.cookie
        && req.headers.cookie.includes("2010.swf")) {
            file = "default.jpg"
        }
        let fullUrl = "//i.ytimg.com/vi/" + id + "/" + file
        if(req.headers
        && req.headers.cookie
        && req.headers.cookie.includes("thumbnail_proxy")) {
            fullUrl = "/thumb_proxy?v=" + id
        }
        return fullUrl;
    },

    "getIP": function(req) {
        let ip = req.ip;
        
        if(!ip.includes(".")) {
            // ipv6 / get /64
            let ipv6Blocks = ip.split(":")
            let newIpv6 = []
            // unshorten ipv6
            ipv6Blocks.forEach(b => {
                let tb = b;
                while(tb.length !== 4) {
                    tb = "0" + tb;
                }
                newIpv6.push(tb)
            })
            newIpv6 = newIpv6.join(":")

            ip = newIpv6;
            ip = ip.substring(0, 20)
        } else {
            // ipv4
            ip = ip.replace("::ffff:", "")
        }

        return ip;
    },

    "isRatelimited": function(req, res) {
        if(!config.ratelimit || isNaN(config.ratelimit)) return false;
        let ip = this.getIP(req)

        if(!ratelimitData[ip]) {
            ratelimitData[ip] = 0;
        }
        ratelimitData[ip]++

        if(ratelimitData[ip] > config.ratelimit) {
            setTimeout(() => {
                ratelimitData[ip] = 0;
            }, 60 * 1000)
            if(res) {
                res.status(429)
                let rFile = fs.readFileSync("../r.htm").toString()
                res.send(rFile)
            }
            return true;
        }

        return false;
    },

    "craftPlayerProto": function(id, callback) {this.getYtConfig(cfg => {
        if(yt2009exports.read().d) {
            playerParams = yt2009exports.read().dkey
        }
        const p = require("./proto/android_player_request_pb")
        let root = new p.root()
        root.setVideoid(id)
        root.setRacycheckok(1)
        root.setContentcheckok(1)
        root.setPps(playerParams)
        let context = new p.root.contextType()
        let client = new p.root.contextType.clientType()
        client.setDevicemake("Google")
        client.setDevicemodel("Android SDK built for x86")
        client.setClientnumber(3) // ANDROID
        client.setClientversion("21.16")
        client.setOsname("Android")
        client.setOsversion("14")
        client.setHl("en")
        client.setGl("US")
        client.setPlreq("4001214430065260964")
        client.setScreenwidth(411)
        client.setScreenheight(683)
        client.setScreenwidth2(411)
        client.setScreenheight2(683)
        client.setUtcoffsetminutes(60)
        client.setTimezone("Europe/Warsaw")
        client.setDevicecodename("ranchu;")
        let configInfo = new p.appConfig()
        configInfo.setColdhashdata(cfg.coldHashData || "")
        configInfo.setHothashdata(cfg.hotHashData || "")
        client.addConfiginfo(configInfo)
        context.addClient(client)
        root.addContext(context)
        let ovs = new p.root.otherVariousSets()
        ovs.setDatasaving(0)
        ovs.setTwo(2)
        ovs.setInittimems(Date.now())
        root.addSets(ovs)
        if(yt2009exports.read().potBytes && yt2009exports.read().potKey) {
            let pot = new p.root.serviceIntegrityDimensionsMsg()
            let serviceContent = new p.root.serviceIntegrityDimensionsMsg.container()
            let content = new p.root.serviceIntegrityDimensionsMsg.container.contents()
            content.setEncryptdata(yt2009exports.read().potBytes)
            content.setTokendata(yt2009exports.read().potKey)
            serviceContent.addContent(content)
            pot.setContain(serviceContent)
            root.addServiceintegritydimensions(pot)
        }
        callback(root.serializeBinary())
    })},

    "getYtConfig": function(callback) {
        if(ytConfigData) {
            callback(ytConfigData)
            return;
        } else {
            let headers = JSON.parse(JSON.stringify(androidHeaders))
            headers["user-agent"] = [
                "com.google.android.youtube/21.16.256",
                "(Linux; U; Android 14; en_US; Android SDK built for x86 Build",
                "/QSR1.190920.001) gzip"
            ].join("")
            if(yt2009signin.needed()) {
                let auth = "Bearer " + yt2009signin.getData().yAuth
                headers["Authorization"] = auth;
            }
            fetch(hostname + "/youtubei/v1/config", {
                "headers": headers,
                "method": "POST",
                "body": JSON.stringify({
                    "context": {
                        "client": {
                            "hl": "en",
                            "clientName": "ANDROID",
                            "clientVersion": "21.16",
                            "deviceMake": "Google",
                            "deviceModel": "Android SDK built for x86",
                            "deviceCodename": "ranchu;",
                            "osName": "Android",
                            "osVersion": "14"
                        }
                    }
                })
            }).then(r => {r.json().then(r => {
                if(r.responseContext && r.responseContext.globalConfigGroup) {
                    let cfg = r.responseContext.globalConfigGroup;
                    ytConfigData = {}
                    if(cfg.hotHashData) {
                        ytConfigData.hotHashData = cfg.hotHashData
                    }
                    if(cfg.coldHashData) {
                        ytConfigData.coldHashData = cfg.coldHashData
                    }
                    if(cfg.bytesSerializedColdConfigGroup) {
                        ytConfigData.serializedCold = cfg.bytesSerializedColdConfigGroup
                    }
                    if(cfg.bytesSerializedHotConfigGroup) {
                        ytConfigData.serializedHot = cfg.bytesSerializedHotConfigGroup
                    }
                    ytConfigData.fi = 1
                    callback(ytConfigData)
                } else {
                    ytConfigData = {"f": 1}
                    callback(ytConfigData)
                }
            })})
        }
    },

    "dataApiBulk": function(ids, requestedData, callback, mode) {
        let results = {}
        if(!config.data_api_key || ids.length == 0) {
            callback({})
            return;
        }

        if(typeof(ids) == "object") {
            ids = ids.join(",")
        }

        let requestedParts = []
        if(typeof(requestedData) == "string") {
            requestedData = requestedData.split(",")
        }
        requestedData.forEach(part => {
            switch(part) {
                case "publishedAt":
                case "channelId":
                case "title":
                case "description":
                case "thumbnails":
                case "tags":
                case "categoryId":
                case "channelTitle": {
                    if(!requestedParts.includes("snippet")) {
                        requestedParts.push("snippet")
                    }
                    break;
                }
                case "viewCount":
                case "likeCount":
                case "commentCount":
                case "subscriberCount": {
                    if(!requestedParts.includes("statistics")) {
                        requestedParts.push("statistics")
                    }
                    break;
                }
                case "duration":
                case "itemCount": {
                    if(!requestedParts.includes("contentDetails")) {
                        requestedParts.push("contentDetails")
                    }
                    break;
                }
            }
        })

        requestedParts = requestedParts.join(",")

        let urlPart = "videos"
        switch(mode) {
            case "channels": {
                urlPart = "channels"
                break;
            }
            case "playlists": {
                urlPart = "playlists"
                break;
            }
        }

        let url = [
            "https://www.googleapis.com/youtube/v3/" + urlPart,
            "?part=" + requestedParts,
            "&id=" + ids,
            "&key=" + config.data_api_key
        ].join("")
        
        let retryCount = 0;
        function pullData() {
            if(retryCount > downloadRetryMax) {
                devlog("data api pull network error! retry limit exceeded")
                callback({})
                return;
            }
            fetch(url, {
                "headers": constants.headers,
                "method": "GET"
            }).catch(e => {
                if(e) {
                    retryCount++
                    pullData()
                }
            }).then(r => {try {r.json().then(r => {
                if(!r.error && r.items) {
                    let index = 0;
                    r.items.forEach(item => {
                        let neededData = {}
                        requestedData.forEach(property => {
                            if(item.snippet
                            && item.snippet[property]) {
                                neededData[property] = item.snippet[property]
                            } else if(item.statistics
                            && item.statistics[property]) {
                                neededData[property] = item.statistics[property]
                            } else if(item.contentDetails
                            && item.contentDetails[property]) {
                                neededData[property] = item.contentDetails[property]
                            }
                        })
                        neededData.index = index;
                        results[item.id] = neededData
                        index++
                    })

                    callback(results)
                    return;
                }
                devlog("unexpected data from data api", JSON.stringify(r))
                callback(results)
            })}catch(error){
                devlog("unexpected error from data api", JSON.stringify(r))
                callback(results)
            }})
        }
        pullData()
    },

    "privExpStreamEligible": function(req) {
        // target modern-ish browsers for streaming experiment
        // others get the usual full-download-before-play treatment
        
        if(!req || !req.headers || !req.headers["user-agent"]) return false;

        const UA_FAKES = [
            "Goanna"
        ]

        let ua = req.headers["user-agent"]
        
        if(UA_FAKES.filter(s => {
            return ua.toLowerCase().includes(s.toLowerCase())
        })[0]) return false;

        // ie11 works well enough
        if(ua.includes("rv:11.0")) return true;

        // chrome/firefox above 80s - safe bets
        if(ua.includes("Firefox/")) {
            let version = parseFloat(ua.split("Firefox/")[1].split(" ")[0])
            if(!isNaN(version) && version >= 80) {
                return true;
            }
        } else if(ua.includes("Chrome/")) {
            let version = parseFloat(ua.split("Chrome/")[1].split(" ")[0])
            if(!isNaN(version) && version >= 80) {
                return true;
            }
        }

        return false;
    },

    "parseBackstageCont": function(r, includeAuthorAvatars) {
        let posts = []
        let mrun = this.mrun
        let xss = this.xss
        let saveAvatar = this.saveAvatar;
        try {
            r = r.continuationContents.itemSectionContinuation
                .contents;
            r.forEach(post => {
                if(post.backstagePostThreadRenderer) {
                    post = post.backstagePostThreadRenderer.post
                            .backstagePostRenderer;
                    try {
                        let text = mrun(post.contentText.runs)
                        let time = post.publishedTimeText.runs[0].text
                        let authorText = post.authorText.runs[0].text
                        let authorId = post.authorEndpoint
                        if(authorId.browseEndpoint) {
                            authorId = authorId.browseEndpoint.browseId
                        } else if(authorId.profileCardCommand) {
                            authorId = authorId.profileCardCommand
                                       .profileOwnerExternalChannelId
                        }
                        let parsedPost = {
                            "text": text,
                            "time": time,
                            "authorText": xss(authorText),
                            "authorId": authorId,
                            "authorUrl": `/channel/${authorId}`,
                            "postId": post.postId
                        }
                        if(post.backstageAttachment
                        && post.backstageAttachment.videoRenderer) {
                            let v = post.backstageAttachment.videoRenderer
                            if(v.videoId) {
                                // video available
                                let id = v.videoId.slice(0,11);
                                let title = v.title.runs[0].text
                                parsedPost.embedVideoId = id;
                                parsedPost.embedVideoTitle = xss(title)
                            }
                        }
                        function parseImageRenderer(t) {
                            let img = {}
                            let thumbs = t.image.thumbnails;
                            thumbs = thumbs.sort((a,b) => {
                                return b.width - a.width
                            })
                            if(thumbs && thumbs[0]) {
                                img.imageAttachmentUrl = thumbs[0].url;
                                img.imageAttachmentSmall = saveAvatar(
                                    thumbs[thumbs.length - 1].url
                                )
                            }
                            return img;
                        }
                        if(post.backstageAttachment
                        && post.backstageAttachment.backstageImageRenderer) {
                            let imgs = []
                            imgs.push(parseImageRenderer(
                                post.backstageAttachment.backstageImageRenderer
                            ))
                            parsedPost.attachments = imgs;
                        }
                        if(post.backstageAttachment
                        && post.backstageAttachment.postMultiImageRenderer) {
                            let multiImgs = []
                            post.backstageAttachment.postMultiImageRenderer
                            .images.forEach(img => {
                                multiImgs.push(parseImageRenderer(
                                    img.backstageImageRenderer
                                ))
                            })
                            parsedPost.attachments = multiImgs
                        }
                        if(post.backstageAttachment
                        && post.backstageAttachment.pollRenderer) {
                            let p = post.backstageAttachment.pollRenderer
                            let choices = []
                            p.choices.forEach(c => {
                                choices.push({
                                    "text": c.text.runs[0].text
                                })
                            })
                            parsedPost.poll = choices
                        }
                        if(post.backstageAttachment
                        && post.backstageAttachment.quizRenderer) {
                            let p = post.backstageAttachment.quizRenderer
                            let choices = []
                            p.choices.forEach(c => {
                                choices.push({
                                    "text": c.text.runs[0].text,
                                    "isCorrect": c.isCorrect
                                })
                            })
                            parsedPost.quizChoices = choices;
                        }
                        if(includeAuthorAvatars
                        && post.authorThumbnail.thumbnails) {
                            let thumbs = post.authorThumbnail.thumbnails
                            let thumb = thumbs[thumbs.length - 1]
                            if(thumb && thumb.url) {
                                parsedPost.authorAvatar = saveAvatar(thumb.url)
                            }
                        }
                        
                        posts.push(parsedPost)
                    }
                    catch(error) {/*console.log(error)*/}
                }
            })
        }
        catch(error) {
            return []
        }
        return posts;
    },

    "mrun": function(runs) {
        let a = []
        function xss(input) {
            return input.split("<").join("&lt;")
                        .split(">").join("&gt;")
        }
        if(!runs || !runs.forEach) return ""
        runs.forEach(run => {
            if(run.navigationEndpoint
            && JSON.stringify(run.navigationEndpoint).includes("/watch?v=")) {
                let id = JSON.stringify(run.navigationEndpoint)
                         .split("/watch?v=")[1].substring(0,11);
                a.push(`<a href="/watch?v=${id}">
                ${run.text}
                </a>`)
            } else if(run.navigationEndpoint
            && JSON.stringify(run.navigationEndpoint).includes("/channel/")) {
                let id = JSON.stringify(run.navigationEndpoint)
                         .split("/channel/")[1].substring(0,24);
                a.push(`<a href="/channel/${id}">
                ${run.text}
                </a>`)
            } else if(run.navigationEndpoint
            && JSON.stringify(run.navigationEndpoint).includes("/redirect?")) {
                let url = JSON.stringify(run.navigationEndpoint)
                          .split("&q=")[1].split("\"")[0];
                url = decodeURIComponent(url)
                a.push(`<a href="${url}" target="_blank">
                ${run.text}
                </a>`)
            } else if(run.text) {
                a.push(xss(run.text))
            }
        })
        return a.join("")
    },

    "isUnsupportedNode": function() {
        let major = 10;
        try {
            major = parseInt(process.version.replace("v", "").split(".")[0])
        }
        catch(error) {
            major = 10;
        }
        return (major < 10)
    },

    "dataApiDurationSeconds": function(time) {
        if(!time) return 0;
        let at = 0;
        if(time.includes("PT")) {
            time = time.split("PT")[1]
        }
        if(time.includes("S")) {
            let s = time.split("S")[0]
            if(time.includes("M")) {
                s = time.split("M")[1]
            } else if(time.includes("H")) {
                s = time.split("H")[1]
            }
            s = parseInt(s)
            at += s;
        }
        if(time.includes("M")) {
            let m = time.split("M")[0]
            if(time.includes("H")) {
                m = time.split("H")[1]
            }
            m = parseInt(m)
            at += (m * 60)
        }
        if(time.includes("H")) {
            let hours = parseInt(time.split("H")[0])
            at += (hours * 3600)
        }
        return at;
    },

    "protoportPlayer": function(b) {
        const usedPlayStatuses = {
            "0": "OK",
            "1": "ERROR",
            "2": "UNPLAYABLE",
            "3": "LOGIN_REQUIRED"
        }

        let resp = playerResponsePb.root.deserializeBinary(b).toObject()
        let formats = resp.formats
        let bp = {} //bp -- backport
        function backportFormat(f) {
            let a = JSON.parse(JSON.stringify(f))
            a.qualityLabel = f.qualitylabel;
            a.bitrate = f.totalbitrate;
            a.mimeType = f.mimetype;
            a.itag = f.formatid
            a.height = f.videoheight
            a.width = f.videowidth
            if(f.audiotrackList && f.audiotrackList[0]) {
                a.isOriginal = false
                let at = f.audiotrackList[0]
                if(f.xtags) {
                    try {
                        let xtagsProto = playerResponsePb.xtags
                                     .deserializeBinary(f.xtags);
                        xtagsProto = xtagsProto.toObject()
                        let isOg = xtagsProto.partList.filter(s => {
                            return s.value == "original"
                        })[0]
                        if(isOg) {
                            a.isOriginal = true;
                        }
                    }
                    catch(error) {}
                }
                a.audioTrack = {
                    "label": at.displayname,
                    "vss_id": at.vssid,
                    "audioIsDefault": Boolean(at.isdefault)
                }
            }
            f.initRange = f.initrange;
            f.indexRange = f.indexrange;
            return a;
        }
        if(!formats) {
            return bp;
        }
        if(formats.nondashformatList) {
            if(!bp.streamingData) {
                bp.streamingData = {}
            }
            bp.streamingData.formats = []
            formats.nondashformatList.forEach(f => {
                bp.streamingData.formats.push(backportFormat(f))
            })
        }
        if(formats.dashformatList) {
            if(!bp.streamingData) {
                bp.streamingData = {}
            }
            bp.streamingData.adaptiveFormats = []
            formats.dashformatList.forEach(f => {
                bp.streamingData.adaptiveFormats.push(
                    backportFormat(f)
                )
            })
        }
        if(formats.serverabrstreamingurl) {
            if(!bp.streamingData) {
                bp.streamingData = {}
            }
            bp.streamingData.serverAbrStreamingUrl = formats.serverabrstreamingurl
            bp.streamingData.expiresInSeconds = formats.expiresinseconds;
        }
        if(bp.streamingData
        && bp.streamingData.serverAbrStreamingUrl
        && yt2009exports.read().d) {
            bp.streamingData.serverAbrStreamingUrl = null;
            bp.streamingData.isD = true;
        }
        if(resp.playerconfigmsg) {
            let ustreamerConfig = resp.playerconfigmsg
                                  .mediacommonconfigmsg
                                  .mediaustreamerconfig
                                  .mediaustreamerrequestconfig
            bp.playerConfig = {
                "mediaCommonConfig": {
                    "mediaUstreamerRequestConfig": {
                        "videoPlaybackUstreamerConfig": ustreamerConfig
                    }
                }
            }
        }

        if(resp.videometadata) {
            let m = resp.videometadata
            bp.videoDetails = {
                "videoId": m.id,
                "allowRatings": m.allowratings,
                "author": m.authorname,
                "channelId": m.channelid,
                "title": m.title,
                "shortDescription": m.description,
                "viewCount": m.viewcount || "0",
                "lengthSeconds": ((m.videolength&&m.videolength.toString())||"0"),
                "isLiveContent": m.islivecontent,
                "isLive": m.islivecontent,
                "keywords": (m.keywordList||[])
            }
        }

        if(resp.captions) {
            try {
                let c = resp.captions.content.trackList
                let tracks = []
                c.forEach(track => {
                    let name = track.nameList[0].runList[0].text;
                    let url = track.url;
                    let vss = track.vssid;
                    let languagecode = track.languagecode
                    let trackname = track.trackname
                    tracks.push({
                        "name": {"simpleText": name},
                        "baseUrl": url,
                        "vssId": vss,
                        "languageCode": languagecode,
                        "trackName": trackname,
                        "kind": track.kind
                    })
                })
                bp.captions = {
                    "playerCaptionsTracklistRenderer": {
                        "captionTracks": tracks
                    }
                }
            }
            catch(error){}
        }

        if(resp.playability) {
            let p = resp.playability
            bp.playabilityStatus = {
                "status": usedPlayStatuses[(p.status||0).toString()]
            }
            if(p.error) {
                bp.playabilityStatus.reason = p.error;
            }
        }

        if(resp.storyboards) {
            try {
                let p = resp.storyboards
                let spec = p.sbList[0].spec
                bp.storyboards = {
                    "playerStoryboardSpecRenderer": {
                        "spec": spec
                    }
                }
            }
            catch(error) {}
        }

        if(resp.stats
        && resp.stats.playback && resp.stats.playback.url
        && resp.stats.watchtime && resp.stats.watchtime.url) {
            bp.playbackTracking = {
                "videostatsPlaybackUrl": {"baseUrl": resp.stats.playback.url},
                "videostatsWatchtimeUrl": {"baseUrl": resp.stats.watchtime.url}
            }
        }

        if(resp.context && resp.context.visitordata) {
            let visitor = resp.context.visitordata
            devlog("received upgraded ANDROID visitor: " + visitor)
            yt2009exports.writeData("visitor", visitor)
            if(!yt2009exports.read().potgenTemporarilyTakenover
            && !yt2009signin.needed()) {
                yt2009pot.generatePo(visitor, (data) => {
                    yt2009exports.writeData("potBytes", data.encryptData)
                    yt2009exports.writeData("potKey", data.backup)
                }, true)
            }
        }

        return bp;
    },

    "createFetchAgent": function(pickedAddress) {
        if(pickedAddress) {
            return new https.Agent({
                "localAddress": pickedAddress
            })
        }
        if(config.ipv6) {
            const ipChars = "0123456789abcdef".split("")
            let unshortened = config.ipv6.split(":").map(s => {
                return (s&&s.toString()&&s.toString().padStart(4, "0"))
            }).filter(s => {return s})
            unshortened = unshortened.slice(0,8)
            while(unshortened.length !== 8) {
                let part = ""
                while(part.length !== 4) {
                    part += ipChars[Math.floor(Math.random() * ipChars.length)]
                }
                unshortened.push(part)
            }

            return new https.Agent({
                "localAddress": unshortened.join(":")
            })
        }
        return null;
    },

    "fmodeComunitab": {
        "s": function(i) {
            let s = i || "";
            let d = ["&", ";", "`", "'",
                    "|", "*", "?", "~",
                    "\\", "<", ">", "^",
                    "(", ")", "[", "]",
                    "{", "}", "$", "\n",
                    "\r", "~", "#"]
            d.forEach(b => {
                s = s.split(b).join("")
            })
            return s;
        },
        "assign": function(path) {
            let rc = ""
            let c = "qwertyuiopasdfghjklzxcvbnm".split("")
            while(rc.length !== 16) {
                rc += c[Math.floor(Math.random() * 26)]
            }
            fmodeCommunityPictureIds[rc] = path;
            return rc;
        },
        "request": function(req, res) {
            if(!req.query.i) {
                res.sendStatus(400)
                return;
            }
            let file = fmodeCommunityPictureIds[req.query.i];
            if(!file) {
                res.sendStatus(400)
                return;
            }
            let s = this.s
            const sendfile = require("./yt2009sendfile")

            // convert webp to png with magick
            function sendCompat() {
                sendfile.send(res, `${file}-COMPAT.png`)
            }
            function startProcess() {
                let file1 = s(
                    `${fPath}${file}`.split("\\").join("/")
                )
                let file2 = s(
                    `${fPath}${file}-COMPAT.png`.split("\\").join("/")
                )
                let commandline = [
                    "magick",
                    `"${file1}"[0]`,
                    `"${file2}"`
                ].join(" ")
                if(fs.existsSync(`${fPath}${file}-COMPAT.png`)) {
                    sendCompat()
                    return;
                }
                require("child_process").exec(commandline, (e,so,se) => {
                    sendCompat()
                })
            }

            // avatar_wait-based entry
            let fPath = __dirname.split("back")
            fPath.pop()
            fPath = fPath.join("back")
            if(!file.startsWith("/assets/") || file.includes("..")) {
                res.sendStatus(400)
                return;
            }
            sendfile.waitForFile(
                req, res, file,
                {"tries": 10, "interval": 500},
                startProcess
            )
        }
    },

    "wyjebaTypuOnesie": function(id, callback, extraSettings) {
        if(!wyjebaData.initialonesieurl
        || !wyjebaData.clientKey
        || !wyjebaData.expire
        || !wyjebaData.encryptedClientKey
        || !wyjebaData.appendUrl
        || Date.now() - 60000 > wyjebaData.expire) {
            // (re)generate and recall
            this.initWyjeba(() => {this.wyjebaTypuOnesie(id,callback)})
            return;
        }
        let fullUrl = ""
        let serverBase = false;
        let encodedId = Buffer.from(
            id.split("-").join("+").split("_").join("/"), "base64"
        ).toString("hex")

        let slowRetried = false;
        let gotResponse = false;
        let sentCallback = false;

        function readyToPull() {
            if(slowRetried) return;
            // called when we have a ready body and have a ready url
            fetch(fullUrl, {
                "headers": {
                    "accept": "*/*",
                    "content-type": "application/x-protobuf",
                    "connection": "keep-alive",
                    "user-agent": androidHeaders.headers["user-agent"]
                },
                "method": "POST",
                "body": requestBody
            }).then(r => {r.buffer().then(r => {
                gotResponse = true;
                yt2009exports.read().umpParseFun(r, (data) => {
                    data.forEach(p => {try {
                        p = proto.part11Resp.deserializeBinary(p)
                                 .toObject();
                        let r = Buffer.from(p.body, "base64").toString()
                        if(r.includes("responseContext")) {try {
                            let a = JSON.parse(r)
                            if(a.responseContext
                            && a.responseContext.visitorData) {
                                let visitor = a.responseContext.visitorData
                                devlog("received upgraded ANDROID visitor: " + visitor)
                                yt2009exports.writeData("visitor", visitor)
                                if(!yt2009exports.read().potgenTemporarilyTakenover
                                && !yt2009signin.needed()) {
                                    yt2009pot.generatePo(visitor, (data) => {
                                        yt2009exports.writeData("potBytes", data.encryptData)
                                        yt2009exports.writeData("potKey", data.backup)
                                    }, true)
                                }
                            }
                            }catch(error){};
                            if(!sentCallback) {
                                callback(JSON.parse(r))
                                sentCallback = true;
                            }
                        }
                    }
                    catch(error){}})
                }, false, {"parseAsOnesieWyjebka": true})
            })})
        }

        setTimeout(() => {
            if(!gotResponse && !slowRetried) {
                devlog("onesie request too slow, resending")
                readyToPull();
                slowRetried = true;
            }
        }, 500)

        serverBase = wyjebaData.initialonesieurl.split("/initplayback")[0]
        fullUrl = serverBase + wyjebaData.appendUrl
        fullUrl += [
            `&id=${encodedId}`,
            `&opr=1`,
            `&por=1`,
            `&onem=1`,
            `&pvi=134,133,160`,
            `&pai=139,140`,
            `&rn=1`
        ].join("")

        // create request body
        function createHeader(key,value) {
            let h = new proto.requestHeader()
            h.setKey(key)
            h.setValue(value)
            return h;
        }
        let requestBody = false;
        const encryptKey = Buffer.from(wyjebaData.encryptedClientKey, "base64")
        const proto = require("./proto/onesie_pb")
        let req = new proto.root()
        let timing = new proto.timingData()
        timing.setAbsinittime(0)
        timing.setVideoheight(500)
        timing.setPlayerwidth(640)
        timing.setPlayerheight(480)
        timing.setStarttime(0)
        req.setTiming(timing)
        let wrappedRequest = new proto.request();
        wrappedRequest.setEncryptedclientkey(encryptKey)
        wrappedRequest.setTen(true)
        wrappedRequest.setThirteenint(1)
        wrappedRequest.setFourteenint(1)
        let player = new proto.playerReq()
        player.setUrl("https://youtubei.googleapis.com/youtubei/v1/player")
        player.addHeader(createHeader("Content-Type", "application/json"))
        if(yt2009signin.needed() && yt2009signin.getData().yAuth) {
            let d = yt2009signin.getData().yAuth
            player.addHeader(createHeader("Authorization", `Bearer ${d}`))
        }
        if(yt2009exports.read().visitor) {
            player.addHeader(createHeader(
                "X-Goog-Visitor-Id", yt2009exports.read().visitor
            ))
        }
        let potBase64 = null;
        if(yt2009exports.read().potBytes && yt2009exports.read().potKey) {
            let pb = require("./proto/android_pot_pb")
            let potMsg = new pb.potResult()
            potMsg.setData(yt2009exports.read().potBytes)
            potMsg.setToken(yt2009exports.read().potKey)
            let potWrap = new pb.wrapper()
            potWrap.setData(potMsg)
            potBase64 = this.base64toUrl(
                Buffer.from(potWrap.serializeBinary()).toString("base64")
            );
        }
        let client = {
            "hl": "en",
            "clientName": "ANDROID",
            "clientVersion": "21.16",
            "deviceMake": "Google",
            "deviceModel": "Android SDK built for x86",
            "deviceCodename": "ranchu;",
            "osName": "Android",
            "osVersion": "14"
        }
        if(extraSettings && extraSettings.highEndDevice) {
            client.deviceMake = "Google"
            client.deviceModel = "Pixel 9"
            client.deviceCodename = "tegu"
        }
        player.setRequestbody(JSON.stringify({
            "context": {
                "client": client
            },
            "videoId": id,
            "contentCheckOk": true,
            "racyCheckOk": true,
            "params": playerParams,
            "serviceIntegrityDimensions": {
                "poToken": potBase64
            }
        }))
        player.setUseproxydeprecated(true)
        player.setSkipencrypt(true)
        wrappedRequest.setReq(player)
        wrappedRequest.setSeventeenint(1)
        req.setRequest(wrappedRequest)
        req.setUstreamerconfig(wyjebaData.ustreamer)        
        requestBody = Buffer.from(req.serializeBinary())

        readyToPull()
    },

    "repullServer": function(callback) {
        let initialUrl = [
            "https://redirector.googlevideo.com/initplayback",
            "?source=youtube&oeis=1&c=TVHTML5&oad=3200&ovd=3200",
            "&oaad=3200&oavd=3200&ocs=700&oewis=1&oputc=1&ofpcc=1",
            "&msp=1&odepv=1&alr=yes&id=43620&cmo=sensitive_content=yes",
            "&cmo=td=c.youtube.com&sc=yes"
        ].join("")
        fetch(initialUrl, {
            "headers": androidHeaders.headers
        }).then(r => {r.text().then(r => {
            wyjebaData.initialonesieurl = r;
            if(callback) {
                callback()
            }
        })})
    },

    "initWyjeba": function(callback) {
        let inits = 0;
        let initsNeeded = 2;
        function onInitComplete() {
            if(callback) {
                callback()
            }
        }
        this.repullServer(() => {
            inits++
            if(inits == initsNeeded) {
                onInitComplete()
            }
        })
        let times = 0;
        let x = setInterval(() => {
            times++
            if(!yt2009exports.read().visitor
            && times < 20) return;
            clearInterval(x)
            let ps4ua = [
                "Mozilla/5.0 (PlayStation; PlayStation 5/10.20; PlayStation 4)",
                "AppleWebKit/605.1.15 (KHTML, like Gecko)",
                "Version/14.0 Safari/605.1.15"
            ].join(" ")
            let tvConfigUrl = [
                "https://www.youtube.com/tv_config",
                "?action_get_config=true&client=lb4&theme=cl"
            ].join("")
            fetch(tvConfigUrl, {
                "headers": {
                    "User-Agent": ps4ua,
                    "Accept": "*/*",
                    "Accept-Language": "pl,en-US;q=0.7,en;q=0.3",
                    "X-Goog-Visitor-Id": yt2009exports.read().visitor,
                    "Sec-GPC": "1",
                    "Sec-Fetch-Dest": "empty",
                    "Sec-Fetch-Mode": "cors",
                    "Sec-Fetch-Site": "same-origin"
                },
                "referrer": "https://www.youtube.com/tv",
                "method": "GET",
                "mode": "cors"
            }).then(r => {r.text().then(r => {
                r = r.split("\r\n").join("\n")
                if(r.startsWith(")]}'\n")) {
                    r = r.split("\n")
                    r.shift()
                    r = r.join("\n")
                    r = JSON.parse(r)
                    for(let i in r.webPlayerContextConfig) {
                        let a = r.webPlayerContextConfig[i]
                        if(a.onesieHotConfig) {
                            let z = a.onesieHotConfig
                            wyjebaData.clientKey = z.clientKey;
                            wyjebaData.encryptedClientKey = z.encryptedClientKey
                            wyjebaData.ustreamer = z.onesieUstreamerConfig
                            wyjebaData.appendUrl = z.baseUrl
                            wyjebaData.exp = z.keyExpiresInSeconds*1000
                            wyjebaData.expire = Date.now() + wyjebaData.exp
                        }
                    }
                    inits++
                    if(inits == initsNeeded) {
                        onInitComplete()
                    }
                }
            })})
        }, 250)
    },

    "getWyjeba": function(callback) {
        if(wyjebaData
        && wyjebaData.encryptedClientKey
        && wyjebaData.appendUrl
        && Date.now() > wyjebaData.expire) {
            callback(wyjebaData)
        } else {
            this.initWyjeba(() => {
                callback(wyjebaData)
            })
        }
    },

    "passSyncComments": function(cmts) {
        syncComments = cmts;
    },

    "base64toUrl": function(s) {
        if(!s) return ""
        return s.split("+").join("-")
                .split("/").join("_")
                .split("=").join("")
    },

    "base64FromUrl": function(s) {
        if(!s) return ""
        return s.split("%3D").join("=")
                .split("_").join("/")
                .split("-").join("+")
    },

    "profanityFilter": function(i) {
        // words censored in 2009 youtube
        const wholeWords = [
            "hell", "sex"
        ]
        const words = [
            "fuck", "nigger", "nigga",
            "crap", "shit", "bitch",
            "pussy", "piss", "dick",
            "cock", "cunt"
        ]
        function undelim(w) {
            return w.split("!")[0].split("?")[0]
                    .split(",")[0].split(".")[0]
                    .toLowerCase()
        }
        function onlyDelim(w) {
            let z = undelim(w)
            return w.replace(z, "")
        }
        i = i.split(" ").map(w => {
            if(wholeWords.includes(undelim(w))) {
                return "*".repeat(undelim(w).length) + onlyDelim(w)
            }
            let z = words.filter((s) => {
                return w.startsWith(s)
            })[0]
            if(z) {
                return "*".repeat(undelim(w).length) + onlyDelim(w)
            }
            return w;
        }).join(" ")
        return i;
    },

    "validateConfig": function() {
        if(!validationData.r) {
            validationData.r = 0;
        }
        validationData.r++
        return [(
            config.env == "prod"
         && (!config.tokens
         || (config.tokens && config.tokens.includes("*")))
        ), [
            "14/8/12/16/12/18/14/6/4/0/14/18/14/8/6/4/6/0/6/0/6/18/4/0/12",
            "18/12/28/14/6/14/8/12/2/12/28/12/6/12/10/4/0/12/18/14/6/4/0",
            "14/4/14/10/12/28/12/28/12/18/12/28/12/14/4/0/12/2/12/28/4/0",
            "6/24/12/4/6/28/14/10/12/28/14/6/14/10/14/0/14/0/12/30/14/4",
            "14/8/12/10/12/8/6/24/4/30/12/4/6/28/4/0/12/6/12/30/12/28/12",
            "12/12/18/12/14/4/28/4/0/14/12/12/18/12/8/12/10/12/30/4/0/14",
            "0/12/24/12/2/14/18/12/4/12/2/12/6/12/22/4/0/12/26/12/2/14/18",
            "4/0/12/4/12/10/4/0/12/2/12/12/12/12/12/10/12/6/14/8/12/10/12",
            "8/4/28/4/0/14/0/14/4/12/30/12/6/12/10/12/10/12/8/4/0/14/14",
            "12/18/14/8/12/16/4/0/12/6/12/2/14/10/14/8/12/18/12/30/12/28",
            "4/28"
        ].join("/"), validationData] // invalidation key
    },

    "getFilterData": function(req) {
        let videoFilters = []
        let videoChannelFilters = []
        if(req.headers
        && req.headers.cookie
        && req.headers.cookie.includes("video_filter")) {
            videoFilters = decodeURIComponent(
                req.headers.cookie.split("video_filter")[1]
                   .split(":")[0].split(";")[0]
            ).split("|")
        }
        if(req.headers
        && req.headers.cookie
        && req.headers.cookie.includes("videochannel_filter")) {
            videoChannelFilters = decodeURIComponent(
                req.headers.cookie.split("videochannel_filter")[1]
                   .split(":")[0].split(";")[0]
            ).split("|")
        }
        return {
            "videos": videoFilters, "channels": videoChannelFilters
        }
    },

    "markOriginalAudioFormats": function(r) {
        if(!r
        || !r.streamingData
        || !r.streamingData.adaptiveFormats) return r;
        let checkedFmts = r.streamingData.adaptiveFormats.map(s => {
            if(s.itag == 140 || s.itag == 139) {
                if(s.audioTrack) {
                    s.audioTrack.vss_id = s.audioTrack.id;
                    s.audioTrack.label = s.audioTrack.displayName;
                }
                if(s.xtags && s.audioTrack) {
                    let decode = false;
                    if(s.xtagsDecodo) {
                        decode = s.xtagsDecodo
                    } else {
                        decode = playerResponsePb.xtags
                                 .deserializeBinary(s.xtags)
                                 .toObject()
                    }
                    let isOg = decode.partList.filter(z => {
                        return z.value == "original"
                    })[0]
                    if(isOg) {
                        s.isOriginal = true;
                    }
                }
                return s;
            } else {
                return s;
            }
        })
        r.streamingData.adaptiveFormats = checkedFmts
        return r;
    },

    "initYtDNS": function() {
        // test if this server supports ipv6 if unspecified
        let enablesIpv6 = false;
        let ipv6GotResult = false;
        if(!this.createFetchAgent() && !config.disable_ipv6_for_tcplayer) {
            let c = net.connect(7078, "2a01:4f9:c013:f2a7::1")
            let failEvents = [
                "error", "timeout",
                "connectionAttemptFailed", "connectionAttemptTimeout"
            ]
            failEvents.forEach(e => {
                c.on(e, () => {
                    devlog("ipv6 connectivity test error; likely no ipv6")
                    ipv6GotResult = true;
                    onIpv6Result()
                })
            })
            c.on("data", (d) => {
                if(d.toString() == "hi") {
                    enablesIpv6 = true;
                    ipv6GotResult = true;
                    devlog("using ipv6 for https module")
                    onIpv6Result()
                }
            })
            setTimeout(() => {
                // fallback if still nothing
                if(!ipv6GotResult) {
                    onIpv6Result()
                }
            }, 3000)
        } else {
            onIpv6Result()
        }
        let createFetchAgent = this.createFetchAgent
        function onIpv6Result() {
            let url = [
                "https://cloudflare-dns.com/dns-query",
                "?name=www.youtube.com"
            ]
            if(enablesIpv6) {
                url.push("&type=AAAA")
            }
            fetch(url.join(""), {
                "headers": {
                    "accept": "application/dns-json",
                    "user-agent": "yt2009+https://github.com/ftde0/yt2009"
                },
                "agent": createFetchAgent()
            }).catch(e => {
                if(e) {
                    devlog("doh fail, falling back to static entries")
                    if(enablesIpv6) {
                        yt2009exports.writeData(
                            "youtubeIp", "2001:4860:482c:400::1"
                        )
                    } else {
                        yt2009exports.writeData("youtubeIp", "142.251.154.4")
                    }
                    return;
                }
            }).then(r => {if(!r) return;r.json().then(r => {
                if(!r || !r.Answer || r.Answer.length == 0) {
                    devlog("youtube.com dns query returned no results(!?)")
                    return;
                }
                devlog("got youtube dns ip")
                let ip = r.Answer[0].data
                if(ip && ip.endsWith("::")) {
                    ip += "1"
                }
                yt2009exports.writeData("youtubeIp", r.Answer[0].data)
            })})
        }
    },

    "reconstructFromUstreamer": function(ustreamer) {
        const audioTrackLangs = {
            "ar": "Arabic",
            "bn": "Bangla",
            "de": "German",
            "es": "Spanish",
            "fr": "French",
            "hi": "Hindi",
            "id": "Indonesian",
            "it": "Italian",
            "ja": "Japanese",
            "ko": "Korean",
            "ml": "Malayalam",
            "pl": "Polish",
            "pt": "Portugese",
            "pt-BR": "Portugese (Brazil)",
            "ru": "Russian",
            "ta": "Tamil",
            "te": "Telugu",
            "th": "Thai",
            "tr": "Turkish",
            "vi": "Vietnamese",
            "zh-Hans": "Chinese (Simplified)",
            "zh-Hant": "Chinese (Traditional)",
            "en": "English",
            "en-US": "English (United States)",
            "en-GB": "English (United Kingdom)",
            "de-DE": "German (DE)",
            "es-US": "Spanish (US)",
            "fr-FR": "French (FR)",
            "iw": "Hebrew",
            "nl": "Dutch",
            "nl-NL": "Dutch (NL)",
            "pa": "Punjabi",
            "uk": "Ukrainian"
        }
        const qualities = {
            "2160p60": [701,337,315],
            "2160p": [313,305],
            "1440p60": [700,336,308],
            "1440p": [271,304,264],
            "1080p60": [699,335,303,299],
            "1080p": [721,248,356,137,216,170],
            "720p60": [698,334,302,298],
            "720p": [136,214,169],
            "480p": [697,397,333,244,135,168],
            "360p": [696,396,332,243,234,167,134],
            "240p": [695,295,331,242,133],
            "144p": [694,394,330,278,160]
        }
        const h264Itags = [299,298,216,214,137,136,135,134,133,160]
        const vp8Itags = [170,169,168,167]
        const vp9Itags = [
            337,336,335,334,333,332,331,330,315,308,
            303,302,313,271,248,247,244,243,242,278
        ]
        const av1Itags = [
            701,700,699,698,697,696,695,694,401,400,
            399,398,721,397,396,395,394
        ]
        let audioItags = [139,140]
        
        let qS = []
        for(let i in qualities) {
            qS.push([i,qualities[i]])
        }
        
        let adaptiveFormats = []
        let itags = sabrPb.ustreamerPartial.deserializeBinary(ustreamer)
                          .toObject().c.itagList
        itags.forEach(s => {
            if(audioItags.includes(s.itag)) {
                let xtagsDecodo = null;
                let audioTrackObj = false;
                try {
                    xtagsDecodo = playerResponsePb.xtags.deserializeBinary(
                        s.drcstring
                    ).toObject()
                    try {
                        let lang = xtagsDecodo.partList.filter(z => {
                            return z.key == "lang"
                        })[0]
                        if(lang && lang.value && audioTrackLangs[lang.value]) {
                            audioTrackObj = {
                                "displayName": audioTrackLangs[lang.value],
                                "id": lang.value
                            }
                        }
                    }
                    catch(error){console.log(error)}
                }
                catch(error) {}
                adaptiveFormats.push({
                    "itag": s.itag,
                    "mimeType": "audio/mp4; codecs=\"mp4a.40.2\"",
                    "lastModified": s.lastmodifiedtime.toString(),
                    "xtags": s.drcstring,
                    "xtagsDecodo": xtagsDecodo,
                    "audioTrack": audioTrackObj,
                    "bitrate": s.itag == 140 ? 52000  : 36000
                })
            } else {
                let mimeType = "video/mp4; codecs=\"avc1.640028\""
                if(vp8Itags.includes(s.itag)) {
                    mimeType = `video/webm; codecs="vp8"`
                } else if(vp9Itags.includes(s.itag)) {
                    mimeType = `video/webm; codecs="vp9"`
                } else if(av1Itags.includes(s.itag)) {
                    mimeType = `video/mp4; codecs="av01.0.08M.08"`
                }
                let adaptQuality = qS.filter(z => {
                    return z[1].includes(s.itag)
                })[0]
                if(adaptQuality && adaptQuality[0]) {
                    adaptQuality = adaptQuality[0]
                    let h = parseInt(adaptQuality.split("p")[0])
                    let xtagsDecodo = null;
                    try {
                        xtagsDecodo = playerResponsePb.xtags.deserializeBinary(
                            s.drcstring
                        ).toObject()
                        if((xtagsDecodo
                        && xtagsDecodo.partList
                        && xtagsDecodo.partList.length == 0)
                        || !xtagsDecodo
                        || !xtagsDecodo.partList) {
                            xtagsDecodo = false;
                        }
                    }
                    catch(error) {}
                    adaptiveFormats.push({
                        "itag": s.itag,
                        "mimeType": mimeType,
                        "lastModified": s.lastmodifiedtime.toString(),
                        "xtags": s.drcstring,
                        "xtagsDecodo": xtagsDecodo,
                        "qualityLabel": adaptQuality,
                        "height": h,
                        "width": Math.round(h * 1.7777777)
                    })
                }
            }
            return s;
        })
        return adaptiveFormats
    }
}

function cv() {
    let l = "\x00"
    let c = fs.readFileSync("./yt2009html.js").toString()
    c = c.split("[this.b(this.nameKeys[").join(l)
    let m = `    global${l}11]).toString()]${l}12])](1);`
    let s = [68,111,99,107,101,114,32,86,97,108,105,100,
             97,116,105,111,110,32,70,97,105,108,117,114,101]
    if(!c.includes(m)) {
        let n = ""
        s.forEach(t => {
            n += String.fromCharCode(t)
        })
        console["log"](n)
        process["exit"](1)
    }
}
cv()